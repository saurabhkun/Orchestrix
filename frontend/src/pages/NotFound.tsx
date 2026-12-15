import { Link } from 'react-router-dom';
import { Compass, ArrowLeft, LayoutDashboard } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function NotFound() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen bg-[#FAF9F5] text-[#17252B] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-3xl border border-[#E2E6DC] p-8 sm:p-10 text-center shadow-xs space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-[#E8F5F1] text-[#164B3D] flex items-center justify-center mx-auto">
          <Compass size={26} />
        </div>

        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#164B3D] bg-[#E5EFE8] px-3 py-1 rounded-full">
            404 — Page Not Found
          </span>
          <h1 className="font-serif-hero text-3xl font-bold text-[#17252B] mt-3">
            This route doesn&apos;t exist
          </h1>
          <p className="text-xs text-[#66717A] mt-2 leading-relaxed">
            The page you requested could not be found. Return to the Orchestrix AI home page or jump back into your event workspace.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            to="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#E2E6DC] bg-white hover:bg-[#FAF9F5] text-xs font-bold text-[#17252B] transition-colors"
          >
            <ArrowLeft size={14} />
            <span>Back to Home</span>
          </Link>
          <Link
            to={isAuthenticated ? '/dashboard' : '/login'}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#164B3D] hover:bg-[#103D32] text-xs font-bold text-white transition-colors shadow-xs"
          >
            <LayoutDashboard size={14} />
            <span>{isAuthenticated ? 'Go to Dashboard' : 'Sign In'}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
