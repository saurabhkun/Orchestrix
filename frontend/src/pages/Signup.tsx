import { Navigate, useLocation } from 'react-router-dom';
import AuthFormCard from '../components/AuthFormCard';
import { useAuth } from '../context/AuthContext';

export default function Signup() {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();
  const fromState = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;
  const target = fromState?.pathname ? `${fromState.pathname}${fromState.search || ''}` : '/dashboard';

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3E9D7] flex items-center justify-center">
        <div className="flex items-center gap-2" role="status" aria-label="Loading">
          <span className="w-3 h-3 bg-[#FF6B35] border-2 border-[#1F1A17] animate-pulse" />
          <span className="w-3 h-3 bg-[#B8A1FF] border-2 border-[#1F1A17] animate-pulse" />
          <span className="w-3 h-3 bg-[#A8D5A2] border-2 border-[#1F1A17] animate-pulse" />
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={target} replace />;
  }

  return <AuthFormCard mode="register" />;
}
