import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/8bit/button';
import { LANDING_ROUTES, ORCHESTRIX_BRAND, SHARED_CONTAINER_CLASS } from '../../data/landingContent';
import { PixelBrandMark } from './PixelIcons';

export type LandingNavSection = 'home' | 'product' | 'agents' | 'how-it-works';

interface LandingNavbarProps {
  activeSection: LandingNavSection;
  isAuthenticated: boolean;
  onScrollToSection: (id: LandingNavSection) => void;
  onGetStarted: () => void;
}

const NAV_LINKS: readonly { id: Exclude<LandingNavSection, 'home'>; label: string }[] = [
  { id: 'product', label: 'Preview' },
  { id: 'agents', label: 'Agents' },
  { id: 'how-it-works', label: 'How it works' },
] as const;

export default function LandingNavbar({
  activeSection,
  isAuthenticated,
  onScrollToSection,
  onGetStarted,
}: LandingNavbarProps) {
  const navigate = useNavigate();

  return (
    <header className="sticky top-0 z-50 bg-[#F3E9D7] border-b-2 border-[#1F1A17]">
      <div className={`${SHARED_CONTAINER_CLASS} h-16 flex items-center justify-between gap-3`}>
        {/* Left: Pixel Brand Mark */}
        <button
          type="button"
          onClick={() => onScrollToSection('home')}
          className="flex items-center gap-2.5 cursor-pointer select-none text-left py-1 focus-visible:outline-2 focus-visible:outline-[#1F1A17]"
        >
          <PixelBrandMark />
          <span className="font-pixel text-[20px] font-bold tracking-tight text-[#1F1A17] leading-none">
            {ORCHESTRIX_BRAND.name}
          </span>
        </button>

        {/* Center: Section Links */}
        <nav
          className="hidden md:flex items-center gap-6 text-[14px] font-retro-body font-semibold"
          aria-label="Primary navigation"
        >
          {NAV_LINKS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onScrollToSection(item.id)}
                className={`px-2.5 py-1 border-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#B8A1FF] text-[#1F1A17] border-[#1F1A17] shadow-[2px_2px_0_0_#1F1A17]'
                    : 'border-transparent text-[#4D433C] hover:text-[#1F1A17] hover:bg-[#EADEC9]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right: Auth Actions */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {!isAuthenticated ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => navigate(LANDING_ROUTES.login)}
              >
                Sign In
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={onGetStarted}
              >
                Get Started
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={() => navigate(LANDING_ROUTES.dashboard)}
            >
              Dashboard
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
