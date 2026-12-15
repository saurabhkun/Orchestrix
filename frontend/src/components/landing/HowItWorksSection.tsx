import { Fragment } from 'react';
import { Badge } from '@/components/ui/8bit/badge';
import { Card } from '@/components/ui/8bit/card';
import { LEVEL_MAP_STEPS, SHARED_CONTAINER_CLASS } from '../../data/landingContent';

function HorizontalLevelPath() {
  return (
    <div className="hidden lg:flex items-center justify-center" aria-hidden="true">
      <div className="flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 bg-[#1F1A17] block" />
        <span className="w-2.5 h-2.5 bg-[#FF6B35] border border-[#1F1A17] block" />
        <span className="w-2.5 h-2.5 bg-[#1F1A17] block" />
        <svg width="16" height="16" viewBox="0 0 8 8" className="pixelated shrink-0">
          <rect x="0" y="3" width="4" height="2" fill="#1F1A17" />
          <rect x="4" y="2" width="2" height="4" fill="#1F1A17" />
          <rect x="6" y="3" width="2" height="2" fill="#FF6B35" />
        </svg>
      </div>
    </div>
  );
}

function VerticalLevelPath() {
  return (
    <div className="flex lg:hidden flex-col items-center py-1 gap-1" aria-hidden="true">
      <span className="w-2.5 h-2.5 bg-[#1F1A17] block" />
      <span className="w-2.5 h-2.5 bg-[#FF6B35] border border-[#1F1A17] block" />
      <span className="w-2.5 h-2.5 bg-[#1F1A17] block" />
    </div>
  );
}

export default function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-16 bg-[#FBF5E9] py-14 sm:py-20 border-b-2 border-[#1F1A17]"
    >
      <div className={`${SHARED_CONTAINER_CLASS} space-y-10`}>
        <div className="max-w-[700px] space-y-3">
          <Badge variant="success" font="mono">
            Level Map
          </Badge>
          <h2 className="font-pixel text-[32px] sm:text-[42px] font-bold text-[#1F1A17] leading-[1.08]">
            How your plan clears every check.
          </h2>
          <p className="font-retro-body text-[15px] sm:text-[16px] text-[#4D433C] leading-relaxed">
            Each stage hands structured data to the next, and PlanForge math locks budget rules before saving revisions.
          </p>
        </div>

        {/* Connected Level Map (static without scroll-triggered reveals) */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr_auto_1fr] gap-3 lg:gap-4 items-stretch">
          {LEVEL_MAP_STEPS.map((step, index) => (
            <Fragment key={step.level}>
              <Card className="w-full p-5 sm:p-6 bg-[#F3E9D7] flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-retro-mono text-xs font-bold px-2.5 py-1 border-2 border-[#1F1A17] text-[#1F1A17] ${step.badgeColor}`}
                    >
                      {step.level}
                    </span>
                    <span className="font-retro-mono text-xs font-bold uppercase text-[#4D433C]">
                      {step.agent}
                    </span>
                  </div>

                  <h3 className="font-pixel text-[24px] font-bold text-[#1F1A17] leading-tight">
                    {step.title}
                  </h3>

                  <p className="font-retro-body text-[14px] text-[#1F1A17] leading-relaxed">
                    {step.description}
                  </p>
                </div>

                <div className="pt-3 border-t-2 border-[#1F1A17] font-retro-body text-[13px] font-semibold text-[#1F1A17]">
                  {step.reward}
                </div>
              </Card>

              {index < LEVEL_MAP_STEPS.length - 1 && (
                <>
                  <HorizontalLevelPath />
                  <VerticalLevelPath />
                </>
              )}
            </Fragment>
          ))}
        </div>
      </div>
    </section>
  );
}
