import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';

function PixelLostMapIllustration() {
  return (
    <svg
      width="80"
      height="80"
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="pixelated mx-auto"
    >
      <rect x="1" y="2" width="14" height="12" fill="#1F1A17" />
      <rect x="2" y="3" width="12" height="10" fill="#F3E9D7" />
      <rect x="4" y="5" width="3" height="1" fill="#1F1A17" />
      <rect x="4" y="6" width="1" height="3" fill="#1F1A17" />
      <rect x="6" y="7" width="3" height="1" fill="#1F1A17" />
      <rect x="8" y="8" width="1" height="2" fill="#1F1A17" />
      <rect x="10" y="9" width="2" height="2" fill="#D93A2B" />
      <rect x="3" y="10" width="2" height="1" fill="#FF6B35" />
      <rect x="10" y="5" width="2" height="2" fill="#B8A1FF" />
    </svg>
  );
}

export default function NotFound() {
  const { isAuthenticated } = useAuth();

  return (
    <main className="min-h-screen bg-[#F3E9D7] text-[#1F1A17] flex items-center justify-center p-5">
      <Card className="max-w-md w-full p-7 sm:p-9 text-center space-y-5">
        <PixelLostMapIllustration />

        <div className="space-y-2">
          <p className="font-retro-mono text-xs font-bold uppercase text-[#D93A2B]">
            Error 404
          </p>
          <h1 className="font-pixel text-[28px] font-bold text-[#1F1A17] leading-tight">
            Page not found
          </h1>
          <p className="font-retro-body text-sm text-[#4D433C] leading-relaxed">
            This route does not exist. Return to the home page or open your workspace.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link to="/">Back to home</Link>
          </Button>
          <Button asChild className="w-full sm:w-auto">
            <Link to={isAuthenticated ? '/dashboard' : '/login'}>
              {isAuthenticated ? 'Go to dashboard' : 'Sign in'}
            </Link>
          </Button>
        </div>
      </Card>
    </main>
  );
}
