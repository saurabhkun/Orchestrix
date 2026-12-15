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
      <div className="min-h-screen bg-[#FAF9F5] flex items-center justify-center">
        <div className="w-7 h-7 border-2 border-[#164B3D]/20 border-t-[#164B3D] rounded-full animate-spin" />
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={target} replace />;
  }

  return <AuthFormCard mode="register" />;
}
