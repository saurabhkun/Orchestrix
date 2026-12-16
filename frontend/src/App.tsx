import { lazy, Suspense, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider } from './context/AppContext';
import { ToastProvider } from './components/app/ToastContext';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';
import AuthModal from './components/AuthModal';
import { ErrorBoundary } from './components/app/ErrorBoundary';

const LandingPage = lazy(() => import('./pages/LandingPage'));
const Login = lazy(() => import('./pages/Login'));
const Signup = lazy(() => import('./pages/Signup'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const MyEvents = lazy(() => import('./pages/MyEvents'));
const Planner = lazy(() => import('./pages/Planner'));
const Budget = lazy(() => import('./pages/Budget'));
const Timeline = lazy(() => import('./pages/Timeline'));
const Tasks = lazy(() => import('./pages/Tasks'));
const Vendors = lazy(() => import('./pages/Vendors'));
const AIWorkspace = lazy(() => import('./pages/AIWorkspace'));
const EventDay = lazy(() => import('./pages/EventDay'));
const CreativeStudio = lazy(() => import('./pages/CreativeStudio'));
const Community = lazy(() => import('./pages/Community'));
const Settings = lazy(() => import('./pages/Settings'));
const NotFound = lazy(() => import('./pages/NotFound'));

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3E9D7]">
        <div className="flex items-center gap-2" role="status" aria-label="Checking session">
          <span className="w-3 h-3 bg-[#FF6B35] border-2 border-[#1F1A17] animate-pulse" />
          <span className="w-3 h-3 bg-[#B8A1FF] border-2 border-[#1F1A17] animate-pulse" />
          <span className="w-3 h-3 bg-[#A8D5A2] border-2 border-[#1F1A17] animate-pulse" />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

function AppLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex bg-[#F3E9D7] text-[#1F1A17] font-retro-body antialiased">
      {/* Shared Left Sidebar + Mobile Drawer */}
      <Sidebar mobileOpen={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />

      {/* Center + Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:h-full lg:overflow-hidden">
        <Topbar onOpenMobileNav={() => setMobileNavOpen(true)} />

        <main className="flex-1 overflow-y-auto">
          <div className="w-full max-w-[1600px] mx-auto">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

function PreserveQueryRedirect({ to }: { to: string }) {
  const location = useLocation();
  return <Navigate to={`${to}${location.search}`} replace />;
}

function RouteLoadingFallback() {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-[#F3E9D7] text-[#1F1A17]"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3 font-retro-mono text-xs font-bold uppercase text-[#1F1A17]">
        <span className="w-3 h-3 bg-[#FF6B35] border-2 border-[#1F1A17] animate-pulse" />
        Loading Orchestrix...
      </div>
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <AppProvider>
          <ToastProvider>
            <BrowserRouter>
              <AuthModal />
              <Suspense fallback={<RouteLoadingFallback />}>
                <ErrorBoundary contextLabel="AppRoutes">
                  <Routes>
              {/* Public Marketing & Auth Routes */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/welcome" element={<Navigate to="/" replace />} />
              <Route path="/landing" element={<Navigate to="/" replace />} />
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />

              {/* Authenticated Multi-Page Application Layout */}
              <Route
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/events" element={<MyEvents />} />
                <Route path="/planner" element={<Planner />} />
                <Route path="/workspace" element={<AIWorkspace />} />
                <Route path="/ai-workspace" element={<PreserveQueryRedirect to="/workspace" />} />
                <Route path="/budget" element={<Budget />} />
                <Route path="/timeline" element={<Timeline />} />
                <Route path="/tasks" element={<Tasks />} />
                <Route path="/vendors" element={<Vendors />} />
                <Route path="/event-day" element={<EventDay />} />
                <Route path="/creative" element={<CreativeStudio />} />
                <Route path="/community" element={<Community />} />
                <Route path="/settings" element={<Settings />} />
              </Route>

              {/* 404 Fallback */}
              <Route path="*" element={<NotFound />} />
            </Routes>
                </ErrorBoundary>
          </Suspense>
        </BrowserRouter>
        </ToastProvider>
      </AppProvider>
    </AuthProvider>
    </MotionConfig>
  );
}
