import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import LandingNavbar, { type LandingNavSection } from '../components/landing/LandingNavbar';
import HeroSection from '../components/landing/HeroSection';
import AgentsSection from '../components/landing/AgentsSection';
import HowItWorksSection from '../components/landing/HowItWorksSection';
import ClosingCtaSection from '../components/landing/ClosingCtaSection';
import LandingFooter from '../components/landing/LandingFooter';
import { LANDING_ROUTES } from '../data/landingContent';

export default function LandingPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [activeSection, setActiveSection] = useState<LandingNavSection>('home');

  const handleNavbarGetStarted = () => {
    navigate(isAuthenticated ? LANDING_ROUTES.dashboard : LANDING_ROUTES.signup);
  };

  const handleStartPlanning = () => {
    navigate(isAuthenticated ? LANDING_ROUTES.planner : LANDING_ROUTES.signup);
  };

  useEffect(() => {
    const handleScroll = () => {
      const scrollPosition = window.scrollY + 140;
      const productEl = document.getElementById('product');
      const agentsEl = document.getElementById('agents');
      const howItWorksEl = document.getElementById('how-it-works');

      const howTop = howItWorksEl
        ? howItWorksEl.getBoundingClientRect().top + window.scrollY
        : null;
      const agentsTop = agentsEl
        ? agentsEl.getBoundingClientRect().top + window.scrollY
        : null;
      const productTop = productEl
        ? productEl.getBoundingClientRect().top + window.scrollY
        : null;

      if (howTop !== null && scrollPosition >= howTop) {
        setActiveSection('how-it-works');
      } else if (agentsTop !== null && scrollPosition >= agentsTop) {
        setActiveSection('agents');
      } else if (productTop !== null && scrollPosition >= productTop && window.scrollY > 120) {
        setActiveSection('product');
      } else {
        setActiveSection('home');
      }
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToSection = (id: LandingNavSection) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="retro-theme min-h-screen bg-[#F3E9D7] text-[#1F1A17] selection:bg-[#FF6B35] selection:text-[#1F1A17]">
        <LandingNavbar
          activeSection={activeSection}
          isAuthenticated={isAuthenticated}
          onScrollToSection={scrollToSection}
          onGetStarted={handleNavbarGetStarted}
        />

        <main>
          <HeroSection
            isAuthenticated={isAuthenticated}
            onStartPlanning={handleStartPlanning}
            onSeeHowItWorks={() => scrollToSection('how-it-works')}
          />

          <AgentsSection />

          <HowItWorksSection />

          <ClosingCtaSection
            isAuthenticated={isAuthenticated}
            onStartPlanning={handleStartPlanning}
          />
        </main>

        <LandingFooter />
      </div>
    </MotionConfig>
  );
}
