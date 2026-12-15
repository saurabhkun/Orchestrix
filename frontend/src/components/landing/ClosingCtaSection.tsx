import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { LANDING_ROUTES, SHARED_CONTAINER_CLASS } from '../../data/landingContent';

interface ClosingCtaSectionProps {
  isAuthenticated: boolean;
  onStartPlanning: () => void;
}

export default function ClosingCtaSection({
  isAuthenticated,
  onStartPlanning,
}: ClosingCtaSectionProps) {
  const navigate = useNavigate();

  return (
    <section className="bg-[#F3E9D7] py-14 sm:py-20">
      <div className={SHARED_CONTAINER_CLASS}>
        <Card className="bg-[#B8A1FF] p-6 sm:p-10 lg:p-12 shadow-[6px_6px_0_0_#1F1A17] flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="space-y-2.5 max-w-[64ch]">
            <h2 className="font-pixel text-[30px] sm:text-[40px] font-bold text-[#1F1A17] leading-[1.08]">
              Ready to test your event plan before deposits go out?
            </h2>
            <p className="font-retro-body text-[15px] sm:text-[16px] text-[#1F1A17] leading-relaxed">
              Start in manual mode or generate a constraint-verified baseline, review risks and dependencies, and lock a clean schedule.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <Button
              type="button"
              variant="default"
              size="lg"
              onClick={onStartPlanning}
            >
              {isAuthenticated ? 'Open workspace' : 'Start planning'}
            </Button>

            {!isAuthenticated ? (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => navigate(LANDING_ROUTES.login)}
              >
                Sign In
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => navigate(LANDING_ROUTES.planner)}
              >
                Open planner
              </Button>
            )}
          </div>
        </Card>
      </div>
    </section>
  );
}
