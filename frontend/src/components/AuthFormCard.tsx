import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Mail, Lock, User as UserIcon, Sparkles, AlertCircle, ArrowRight, ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface AuthFormCardProps {
  mode: 'login' | 'register';
}

export default function AuthFormCard({ mode }: AuthFormCardProps) {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const fromState = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;
  const redirectTarget = fromState?.pathname
    ? `${fromState.pathname}${fromState.search || ''}`
    : '/dashboard';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        if (!name.trim()) {
          setError('Name is required');
          setLoading(false);
          return;
        }
        await register(email, password, name);
      }
      navigate(redirectTarget, { replace: true });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Authentication failed. Please check your credentials.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F5] text-[#17252B] flex flex-col justify-between p-6 sm:p-10">
      <div className="max-w-7xl w-full mx-auto flex items-center justify-between">
        <Link to="/" className="flex items-center gap-3 group select-none">
          <div className="relative w-8 h-8 flex items-center justify-center shrink-0">
            <div className="absolute left-0 top-0 w-5 h-7 bg-[#164B3D] rounded-[50%_50%_50%_50%/70%_70%_30%_30%] -rotate-12 transition-transform group-hover:scale-105" />
            <div className="absolute right-0 bottom-0 w-4 h-6 bg-[#52B9A3] rounded-[50%_50%_50%_50%/30%_30%_70%_70%] opacity-90 transition-transform group-hover:scale-105" />
          </div>
          <div className="flex flex-col">
            <span className="text-xl font-bold tracking-tight text-[#17252B] leading-none">
              Orchestrix AI
            </span>
            <span className="text-[10px] text-[#66717A] font-medium tracking-wide mt-1">
              Three Agents. One Flawless Event.
            </span>
          </div>
        </Link>

        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#66717A] hover:text-[#164B3D] transition-colors"
        >
          <ArrowLeft size={14} />
          <span>Back to Home</span>
        </Link>
      </div>

      <div className="w-full max-w-md mx-auto my-8">
        <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-[#E2E6DC]">
          <div className="w-12 h-12 rounded-2xl bg-[#E8F5F1] text-[#164B3D] flex items-center justify-center mb-4">
            <Sparkles size={22} />
          </div>

          <h1 className="font-serif-hero text-2xl sm:text-3xl font-bold text-[#17252B] tracking-tight">
            {mode === 'login' ? 'Welcome back' : 'Create your account'}
          </h1>
          <p className="text-xs text-[#66717A] mt-1.5 leading-relaxed">
            {mode === 'login'
              ? 'Sign in to access your events, deterministic budgets, and three-agent workspace.'
              : 'Start planning intelligent, constraint-verified celebrations with Orchestrix AI.'}
          </p>

          <div className="flex bg-[#F0F2EC] p-1 rounded-xl mt-5 mb-5 border border-[#E2E6DC]">
            <Link
              to="/login"
              state={location.state}
              className={`flex-1 py-1.5 text-center text-xs font-bold rounded-lg transition-all ${
                mode === 'login'
                  ? 'bg-white text-[#164B3D] shadow-xs'
                  : 'text-[#66717A] hover:text-[#17252B]'
              }`}
            >
              Sign In
            </Link>
            <Link
              to="/signup"
              state={location.state}
              className={`flex-1 py-1.5 text-center text-xs font-bold rounded-lg transition-all ${
                mode === 'register'
                  ? 'bg-white text-[#164B3D] shadow-xs'
                  : 'text-[#66717A] hover:text-[#17252B]'
              }`}
            >
              Create Account
            </Link>
          </div>

          {error && (
            <div role="alert" className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <div>
                <label className="block text-[11px] font-bold text-[#17252B] uppercase tracking-wider mb-1">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    required
                    placeholder="e.g. Alex Morgan"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#E2E6DC] text-xs focus:outline-none focus:border-[#52B9A3] focus:ring-1 focus:ring-[#52B9A3]/30"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-[#17252B] uppercase tracking-wider mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#E2E6DC] text-xs focus:outline-none focus:border-[#52B9A3] focus:ring-1 focus:ring-[#52B9A3]/30"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#17252B] uppercase tracking-wider mb-1">
                Password
              </label>
              <div className="relative">
                <Lock size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#E2E6DC] text-xs focus:outline-none focus:border-[#52B9A3] focus:ring-1 focus:ring-[#52B9A3]/30"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-3 bg-[#164B3D] hover:bg-[#103D32] text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </form>

          <p className="text-[11px] text-[#66717A] text-center mt-5">
            {mode === 'login' ? (
              <>
                Don&apos;t have an account yet?{' '}
                <Link to="/signup" state={location.state} className="text-[#164B3D] font-bold hover:underline">
                  Sign up
                </Link>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <Link to="/login" state={location.state} className="text-[#164B3D] font-bold hover:underline">
                  Sign in
                </Link>
              </>
            )}
          </p>
        </div>
      </div>

      <p className="text-center text-xs text-[#66717A]">
        Orchestrix AI — Three Agents. One Flawless Event.
      </p>
    </div>
  );
}
