import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Input } from '@/components/ui/8bit/input';
import { SHARED_CONTAINER_CLASS } from '../data/landingContent';
import { PixelBrandMark } from './landing/PixelIcons';
import { useAuth } from '../context/AuthContext';

interface AuthFormCardProps {
  mode: 'login' | 'register';
}

export default function AuthFormCard({ mode }: AuthFormCardProps) {
  const { login, demoLogin, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const locationState = (location.state as {
    from?: { pathname?: string; search?: string };
    passwordChanged?: boolean;
  } | null);
  const fromState = locationState?.from;
  const passwordChangedNotice = Boolean(locationState?.passwordChanged);
  const redirectTarget = fromState?.pathname
    ? `${fromState.pathname}${fromState.search || ''}`
    : '/dashboard';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'register' && !name.trim()) {
      setError('Full name is required.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(email.trim(), password, name.trim());
      }
      navigate(redirectTarget, { replace: true });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Authentication failed. Check your credentials.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    if (loading) return;
    setError(null);
    setEmail('evaluator@orchestrix.ai');
    setPassword('OrchestrixDemo@2026');
    setLoading(true);
    try {
      await demoLogin();
      navigate(redirectTarget, { replace: true });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Quick evaluator login failed. Try again.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="retro-theme min-h-screen bg-[#F3E9D7] text-[#1F1A17] flex flex-col justify-between">
      {/* Top Navigation Strip */}
      <header className="border-b-2 border-[#1F1A17] bg-[#F3E9D7]">
        <div className={`${SHARED_CONTAINER_CLASS} h-16 flex items-center justify-between gap-4`}>
          <Link to="/" className="flex items-center gap-2.5 select-none">
            <PixelBrandMark />
            <span className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
              Orchestrix
            </span>
          </Link>

          <Link
            to="/"
            className="font-retro-body text-sm font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B]"
          >
            Back to home
          </Link>
        </div>
      </header>

      {/* Main Split Content */}
      <main className={`${SHARED_CONTAINER_CLASS} flex-1 flex items-center py-10 sm:py-14`}>
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left: Headline & Clear Explanation */}
          <div className="lg:col-span-6 space-y-4 max-w-[540px]">
            <h1 className="font-pixel text-[34px] sm:text-[46px] lg:text-[52px] font-bold text-[#1F1A17] leading-[1.06]">
              {mode === 'login' ? 'Sign in to your event workspace.' : 'Create an account to start planning.'}
            </h1>
            <p className="font-retro-body text-base text-[#4D433C] leading-relaxed">
              {mode === 'login'
                ? 'Open saved event baselines, review budget categories and vendor statuses, or run constraint checks on schedule changes.'
                : 'Build your event manually or generate an initial plan with Mastermind, Workhorse and Devil\'s Advocate, backed by deterministic budget checks.'}
            </p>
            <div className="pt-2 border-t-2 border-[#1F1A17]/20 font-retro-mono text-xs text-[#4D433C] space-y-1">
              <p>Saved baselines keep budgets, task dependencies and vendor quotes in one place.</p>
            </div>
          </div>

          {/* Right: Form Card */}
          <div className="lg:col-span-6 w-full max-w-md lg:ml-auto">
            <Card className="bg-[#FBF5E9] p-6 sm:p-8 shadow-[6px_6px_0_0_#1F1A17] space-y-5">
              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F3E9D7] border-2 border-[#1F1A17]">
                <Link
                  to="/login"
                  state={location.state}
                  className={`py-2 text-center font-retro-mono text-xs font-bold uppercase transition-colors ${
                    mode === 'login'
                      ? 'bg-[#FF6B35] text-[#1F1A17] border-2 border-[#1F1A17]'
                      : 'text-[#4D433C] hover:text-[#1F1A17] border-2 border-transparent'
                  }`}
                >
                  Sign In
                </Link>
                <Link
                  to="/signup"
                  state={location.state}
                  className={`py-2 text-center font-retro-mono text-xs font-bold uppercase transition-colors ${
                    mode === 'register'
                      ? 'bg-[#B8A1FF] text-[#1F1A17] border-2 border-[#1F1A17]'
                      : 'text-[#4D433C] hover:text-[#1F1A17] border-2 border-transparent'
                  }`}
                >
                  Create Account
                </Link>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 border-2 border-[#1F1A17] bg-[#FDE6E2] text-[#1F1A17] text-xs font-semibold flex items-start gap-2"
                >
                  <AlertTriangle size={15} className="text-[#D93A2B] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {mode === 'register' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-name"
                      className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                    >
                      Full name
                    </label>
                    <Input
                      id="auth-name"
                      type="text"
                      required
                      autoComplete="name"
                      placeholder="Alex Morgan"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                )}

                {mode === 'login' && passwordChangedNotice && !error && (
                  <div
                    role="status"
                    className="p-3 bg-[#A8D5A2] border-2 border-[#1F1A17] text-[#1F1A17] text-xs font-retro-body flex items-start gap-2"
                  >
                    <CheckCircle2 size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Password updated. Sign in with your new password.</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-email"
                    className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                  >
                    Email address
                  </label>
                  <Input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                {mode === 'login' && passwordChangedNotice && !error && (
                  <div
                    role="status"
                    className="p-3 bg-[#A8D5A2] border-2 border-[#1F1A17] text-[#1F1A17] text-xs font-retro-body flex items-start gap-2"
                  >
                    <CheckCircle2 size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Password updated. Sign in with your new password.</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      placeholder="Minimum 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pr-11"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[#1F1A17] hover:bg-[#EADEC9] cursor-pointer"
                    >
                      {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                    </button>
                  </div>
                  {mode === 'login' && (
                    <div className="flex justify-end pt-0.5">
                      <Link
                        to="/forgot-password"
                        className="font-retro-body text-xs font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] focus-visible:outline-2 focus-visible:outline-[#1F1A17]"
                      >
                        Forgot password?
                      </Link>
                    </div>
                  )}
                </div>

                <Button
                  type="submit"
                  variant="default"
                  size="lg"
                  disabled={loading}
                  className="w-full"
                >
                  {loading
                    ? 'Submitting...'
                    : mode === 'login'
                      ? 'Sign In'
                      : 'Create Account'}
                </Button>
              </form>

              {mode === 'login' && (
                <div className="p-3.5 border-2 border-[#1F1A17] bg-[#F3E9D7] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17]">
                      Evaluator Quick Access
                    </span>
                    <span className="font-retro-mono text-[10px] font-bold px-1.5 py-0.5 border border-[#1F1A17] bg-[#A8D5A2] text-[#1F1A17]">
                      1-Click
                    </span>
                  </div>
                  <div className="font-retro-mono text-[11px] text-[#4D433C] space-y-0.5 break-all">
                    <div>ID: <span className="font-bold text-[#1F1A17]">evaluator@orchestrix.ai</span></div>
                    <div>Pass: <span className="font-bold text-[#1F1A17]">OrchestrixDemo@2026</span></div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={loading}
                    onClick={handleDemoLogin}
                    className="w-full"
                  >
                    {loading ? 'Signing in...' : 'Quick Evaluator Login'}
                  </Button>
                </div>
              )}

              <p className="font-retro-body text-xs text-[#4D433C] text-center pt-1">
                {mode === 'login' ? (
                  <>
                    Need an account?{' '}
                    <Link
                      to="/signup"
                      state={location.state}
                      className="font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B]"
                    >
                      Create one
                    </Link>
                  </>
                ) : (
                  <>
                    Already registered?{' '}
                    <Link
                      to="/login"
                      state={location.state}
                      className="font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B]"
                    >
                      Sign in
                    </Link>
                  </>
                )}
              </p>
            </Card>
          </div>
        </div>
      </main>

      {/* Footer Strip */}
      <footer className="border-t-2 border-[#1F1A17] bg-[#F3E9D7] py-4">
        <div className={`${SHARED_CONTAINER_CLASS} font-retro-mono text-xs text-[#4D433C]`}>
          Orchestrix AI event planning workspace
        </div>
      </footer>
    </div>
  );
}
