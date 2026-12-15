import { Button } from '@/components/ui/8bit/button';
import { ORCHESTRIX_BRAND, SHARED_CONTAINER_CLASS } from '../../data/landingContent';
import HeroProductWindow from './HeroProductWindow';

interface HeroSectionProps {
  isAuthenticated: boolean;
  onStartPlanning: () => void;
  onSeeHowItWorks: () => void;
}

export default function HeroSection({
  isAuthenticated,
  onStartPlanning,
  onSeeHowItWorks,
}: HeroSectionProps) {
  return (
    <section
      id="home"
      className="scroll-mt-16 bg-[#F3E9D7] pt-6 sm:pt-8 lg:pt-10 pb-12 sm:pb-16 border-b-2 border-[#1F1A17]"
    >
      <div className={`${SHARED_CONTAINER_CLASS} space-y-6 sm:space-y-8`}>
        {/* Left-Aligned Hero Headline + Short Sentence + Single Primary CTA + Text Link */}
        <div className="max-w-[920px] text-left space-y-4">
          <h1 className="font-pixel text-[34px] sm:text-[48px] lg:text-[56px] xl:text-[62px] font-bold text-[#1F1A17] leading-[1.03] tracking-tight">
            <span className="block">{ORCHESTRIX_BRAND.heroLine1}</span>
            <span className="block">
              <span className="bg-[#FF6B35] text-[#1F1A17] px-2 border-2 border-[#1F1A17] inline-block mt-1">
                {ORCHESTRIX_BRAND.heroLine2}
              </span>
            </span>
          </h1>

          <p className="font-retro-body text-[15px] sm:text-[17px] text-[#4D433C] max-w-[60ch] leading-relaxed">
            {ORCHESTRIX_BRAND.heroDescription}
          </p>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <Button
              type="button"
              variant="default"
              size="lg"
              onClick={onStartPlanning}
            >
              {isAuthenticated ? 'Open workspace' : 'Start planning'}
            </Button>

            <button
              type="button"
              onClick={onSeeHowItWorks}
              className="font-retro-body text-[15px] font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] cursor-pointer py-2"
            >
              See how it works
            </button>
          </div>
        </div>

        {/* Wide Tabbed Product Window peeking directly into 1366x768 first viewport */}
        <HeroProductWindow />
      </div>
    </section>
  );
}
