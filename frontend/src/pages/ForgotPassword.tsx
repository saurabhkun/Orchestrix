import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Input } from '@/components/ui/8bit/input';
import { SHARED_CONTAINER_CLASS } from '../data/landingContent';
import { PixelBrandMark } from '../components/landing/PixelIcons';
import api from '../api/client';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [sentMessage, setSentMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }

    setStatus('sending');
    try {
      const res = await api.forgotPassword(trimmed);
      setSentMessage(
        res?.message ||
          'If an account exists for that email address, a password reset link has been sent.'
      );
      setStatus('sent');
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not process your request right now. Please try again.';
      setError(msg);
      setStatus('idle');
    }
  };

  return (
    <div className="retro-theme min-h-screen bg-[#F3E9D7] text-[#1F1A17] flex flex-col justify-between">
      <header className="border-b-2 border-[#1F1A17] bg-[#F3E9D7]">
        <div className={`${SHARED_CONTAINER_CLASS} h-16 flex items-center justify-between gap-4`}>
          <Link to="/" className="flex items-center gap-2.5 select-none">
            <PixelBrandMark />
            <span className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
              Orchestrix
            </span>
          </Link>

          <Link
            to="/login"
            className="font-retro-body text-sm font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] focus-visible:outline-2 focus-visible:outline-[#1F1A17]"
          >
            Back to sign in
          </Link>
        </div>
      </header>

      <main className={`${SHARED_CONTAINER_CLASS} flex-1 flex items-center py-10 sm:py-14`}>
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-4 max-w-[540px]">
            <h1 className="font-pixel text-[34px] sm:text-[46px] lg:text-[52px] font-bold text-[#1F1A17] leading-[1.06]">
              Reset your account password.
            </h1>
            <p className="font-retro-body text-base text-[#4D433C] leading-relaxed">
              Enter the email address linked to your Orchestrix account and we will send a single-use reset link valid for 15 minutes.
            </p>
            <div className="pt-2 border-t-2 border-[#1F1A17]/20 font-retro-mono text-xs text-[#4D433C]">
              Reset links work once and expire automatically.
            </div>
          </div>

          <div className="lg:col-span-6 w-full max-w-[480px] lg:ml-auto">
            <Card className="p-6 sm:p-8 space-y-5">
              <div className="space-y-1 border-b-2 border-[#1F1A17] pb-4">
                <h2 className="font-pixel text-[24px] font-bold text-[#1F1A17] leading-tight">
                  {status === 'sent' ? 'Check your inbox' : 'Forgot password'}
                </h2>
                <p className="font-retro-body text-xs text-[#4D433C]">
                  {status === 'sent'
                    ? 'Open the reset link in your email to choose a new password.'
                    : 'Request a password reset link by email.'}
                </p>
              </div>

              {status === 'sent' ? (
                <div className="space-y-4">
                  <div
                    role="status"
                    className="p-4 bg-[#A8D5A2] border-2 border-[#1F1A17] text-[#1F1A17] text-xs font-retro-body flex items-start gap-2.5"
                  >
                    <CheckCircle2 size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="font-bold">Request received</p>
                      <p>{sentMessage}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setStatus('idle');
                        setError(null);
                      }}
                    >
                      Try another email
                    </Button>
                    <Link
                      to="/login"
                      className="font-retro-body text-xs font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] focus-visible:outline-2 focus-visible:outline-[#1F1A17]"
                    >
                      Return to sign in
                    </Link>
                  </div>
                </div>
              ) : (
                <form noValidate onSubmit={handleSubmit} className="space-y-4">
                  {error && (
                    <div
                      role="alert"
                      className="p-3 bg-[#D93A2B] border-2 border-[#1F1A17] text-[#FBF5E9] text-xs font-retro-body flex items-start gap-2"
                    >
                      <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label
                      htmlFor="forgot-email"
                      className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                    >
                      Email address
                    </label>
                    <Input
                      id="forgot-email"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={email}
                      disabled={status === 'sending'}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setError(null);
                      }}
                    />
                  </div>

                  <Button
                    type="submit"
                    variant="default"
                    size="lg"
                    disabled={status === 'sending'}
                    className="w-full"
                  >
                    {status === 'sending' ? 'Sending...' : 'Send reset link'}
                  </Button>
                </form>
              )}

              <p className="font-retro-body text-xs text-[#4D433C] text-center pt-1">
                Remembered your password?{' '}
                <Link
                  to="/login"
                  className="font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] focus-visible:outline-2 focus-visible:outline-[#1F1A17]"
                >
                  Sign in
                </Link>
              </p>
            </Card>
          </div>
        </div>
      </main>

      <footer className="border-t-2 border-[#1F1A17] bg-[#F3E9D7] py-4">
        <div className={`${SHARED_CONTAINER_CLASS} font-retro-mono text-xs text-[#4D433C]`}>
          Orchestrix AI event planning workspace
        </div>
      </footer>
    </div>
  );
}
