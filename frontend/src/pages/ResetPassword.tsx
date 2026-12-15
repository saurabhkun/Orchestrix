import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Input } from '@/components/ui/8bit/input';
import { SHARED_CONTAINER_CLASS } from '../data/landingContent';
import { PixelBrandMark } from '../components/landing/PixelIcons';
import api from '../api/client';

type ResetViewStatus = 'ready' | 'sending' | 'invalid' | 'changed';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = (searchParams.get('token') || '').trim();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [status, setStatus] = useState<ResetViewStatus>(token ? 'ready' : 'invalid');
  const [error, setError] = useState<string | null>(
    token ? null : 'This password reset link is missing a token or is invalid.'
  );

  const effectiveStatus: ResetViewStatus = !token ? 'invalid' : status;

  useEffect(() => {
    if (effectiveStatus !== 'changed') return;
    const timer = window.setTimeout(() => {
      navigate('/login', { replace: true, state: { passwordChanged: true } });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [effectiveStatus, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setStatus('invalid');
      setError('Invalid or expired password reset link.');
      return;
    }

    setError(null);
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setStatus('sending');
    try {
      await api.resetPassword(token, password);
      setStatus('changed');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Invalid or expired password reset link.';
      const lowered = msg.toLowerCase();
      if (lowered.includes('invalid') || lowered.includes('expired') || lowered.includes('link')) {
        setStatus('invalid');
      } else {
        setStatus('ready');
      }
      setError(msg);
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
              Choose a new password.
            </h1>
            <p className="font-retro-body text-base text-[#4D433C] leading-relaxed">
              Enter a new password of at least 6 characters. After updating, you will be redirected to sign in with your new credentials.
            </p>
            <div className="pt-2 border-t-2 border-[#1F1A17]/20 font-retro-mono text-xs text-[#4D433C]">
              Reset links cannot be reused after a successful password change.
            </div>
          </div>

          <div className="lg:col-span-6 w-full max-w-[480px] lg:ml-auto">
            <Card className="p-6 sm:p-8 space-y-5">
              <div className="space-y-1 border-b-2 border-[#1F1A17] pb-4">
                <h2 className="font-pixel text-[24px] font-bold text-[#1F1A17] leading-tight">
                  {effectiveStatus === 'changed'
                    ? 'Password changed'
                    : effectiveStatus === 'invalid'
                      ? 'Invalid or expired link'
                      : 'Set new password'}
                </h2>
                <p className="font-retro-body text-xs text-[#4D433C]">
                  {effectiveStatus === 'changed'
                    ? 'Your password has been updated. Taking you to sign in.'
                    : effectiveStatus === 'invalid'
                      ? 'Request a fresh reset link to continue.'
                      : 'Create a strong password for your account.'}
                </p>
              </div>

              {effectiveStatus === 'changed' ? (
                <div className="space-y-4">
                  <div
                    role="status"
                    className="p-4 bg-[#A8D5A2] border-2 border-[#1F1A17] text-[#1F1A17] text-xs font-retro-body flex items-start gap-2.5"
                  >
                    <CheckCircle2 size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="font-bold">Password updated</p>
                      <p>Redirecting you to the sign-in page now.</p>
                    </div>
                  </div>

                  <Button
                    type="button"
                    size="lg"
                    className="w-full"
                    onClick={() =>
                      navigate('/login', { replace: true, state: { passwordChanged: true } })
                    }
                  >
                    Go to sign in
                  </Button>
                </div>
              ) : effectiveStatus === 'invalid' ? (
                <div className="space-y-4">
                  <div
                    role="alert"
                    className="p-4 bg-[#D93A2B] border-2 border-[#1F1A17] text-[#FBF5E9] text-xs font-retro-body flex items-start gap-2.5"
                  >
                    <AlertTriangle size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{error || 'This password reset link is invalid or has expired.'}</span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <Link
                      to="/forgot-password"
                      className="inline-flex items-center justify-center border-2 border-[#1F1A17] bg-[#FF6B35] px-4 py-2 font-retro-body text-xs font-bold text-[#1F1A17] shadow-[4px_4px_0_0_#1F1A17] hover:bg-[#ff7f50] focus-visible:outline-2 focus-visible:outline-[#1F1A17]"
                    >
                      Request a new link
                    </Link>
                    <Link
                      to="/login"
                      className="font-retro-body text-xs font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] focus-visible:outline-2 focus-visible:outline-[#1F1A17]"
                    >
                      Back to sign in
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
                      htmlFor="reset-password"
                      className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                    >
                      New password
                    </label>
                    <div className="relative">
                      <Input
                        id="reset-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        placeholder="Minimum 6 characters"
                        value={password}
                        disabled={status === 'sending'}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          setError(null);
                        }}
                        className="pr-11"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[#1F1A17] hover:bg-[#EADEC9] cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff size={16} aria-hidden="true" />
                        ) : (
                          <Eye size={16} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="reset-password-confirm"
                      className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                    >
                      Confirm new password
                    </label>
                    <div className="relative">
                      <Input
                        id="reset-password-confirm"
                        type={showConfirm ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        placeholder="Re-enter your password"
                        value={confirmPassword}
                        disabled={status === 'sending'}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          setError(null);
                        }}
                        className="pr-11"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm((prev) => !prev)}
                        aria-label={showConfirm ? 'Hide confirmed password' : 'Show confirmed password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[#1F1A17] hover:bg-[#EADEC9] cursor-pointer"
                      >
                        {showConfirm ? (
                          <EyeOff size={16} aria-hidden="true" />
                        ) : (
                          <Eye size={16} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    variant="default"
                    size="lg"
                    disabled={status === 'sending'}
                    className="w-full"
                  >
                    {status === 'sending' ? 'Updating password...' : 'Update password'}
                  </Button>
                </form>
              )}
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
