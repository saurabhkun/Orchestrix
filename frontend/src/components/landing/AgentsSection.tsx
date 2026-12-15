import { ArrowDown, ArrowRight } from 'lucide-react';
import { Badge } from '@/components/ui/8bit/badge';
import { Card } from '@/components/ui/8bit/card';
import { AGENT_HANDOFF_CHAIN, SHARED_CONTAINER_CLASS } from '../../data/landingContent';
import {
  PixelAdvocateIcon,
  PixelMastermindIcon,
  PixelWorkhorseIcon,
} from './PixelIcons';

const CHARACTER_ICONS = {
  mastermind: PixelMastermindIcon,
  workhorse: PixelWorkhorseIcon,
  devils_advocate: PixelAdvocateIcon,
} as const;

export default function AgentsSection() {
  return (
    <section
      id="agents"
      className="scroll-mt-16 bg-[#F3E9D7] py-14 sm:py-20 border-b-2 border-[#1F1A17]"
    >
      <div className={`${SHARED_CONTAINER_CLASS} space-y-8`}>
        <div className="max-w-[700px] space-y-3">
          <Badge variant="secondary" font="mono">
            Agent Handoff
          </Badge>
          <h2 className="font-pixel text-[32px] sm:text-[42px] font-bold text-[#1F1A17] leading-[1.08]">
            One chained handoff where every output feeds the next step.
          </h2>
          <p className="font-retro-body text-[15px] sm:text-[16px] text-[#4D433C] leading-relaxed">
            Instead of generating unrelated blocks in parallel, each stage passes concrete planning artifacts downstream before PlanForge checks lock the numbers.
          </p>
        </div>

        {/* Single Chained Handoff Ledger (static, no hover lift, outputs visibly feed forward) */}
        <Card className="p-0 overflow-hidden bg-[#FBF5E9] shadow-[6px_6px_0_0_#1F1A17]">
          <div className="divide-y-2 divide-[#1F1A17]">
            {AGENT_HANDOFF_CHAIN.map((stage, index) => {
              const PixelIcon = CHARACTER_ICONS[stage.id];
              return (
                <div
                  key={stage.id}
                  className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center"
                >
                  {/* Agent Identity + Custom Pixel Sprite */}
                  <div className="lg:col-span-3 flex items-center gap-3.5">
                    <div
                      className={`w-12 h-12 border-2 border-[#1F1A17] ${stage.accentBg} flex items-center justify-center shrink-0`}
                    >
                      <PixelIcon />
                    </div>
                    <div className="min-w-0">
                      <span className="font-retro-mono text-[10px] font-bold uppercase text-[#4D433C] block">
                        Stage {index + 1}
                      </span>
                      <h3 className="font-pixel text-[22px] font-bold text-[#1F1A17] leading-tight">
                        {stage.name}
                      </h3>
                      <p className="font-retro-mono text-[11px] font-bold text-[#4D433C]">
                        {stage.role}
                      </p>
                    </div>
                  </div>

                  {/* Receives Input */}
                  <div className="lg:col-span-4 border-2 border-[#1F1A17] bg-[#F3E9D7] p-3.5">
                    <span className="font-retro-mono text-[10px] font-bold uppercase text-[#4D433C] block">
                      Receives
                    </span>
                    <p className="font-retro-body text-[13px] sm:text-[14px] font-medium text-[#1F1A17] mt-1 leading-snug">
                      {stage.receives}
                    </p>
                  </div>

                  {/* Output Produced */}
                  <div className="lg:col-span-5 space-y-2">
                    <div className="border-2 border-[#1F1A17] bg-[#FBF5E9] p-3.5">
                      <span className="font-retro-mono text-[10px] font-bold uppercase text-[#1F1A17] block">
                        Produces
                      </span>
                      <p className="font-retro-body text-[13px] sm:text-[14px] font-bold text-[#1F1A17] mt-1 leading-snug">
                        {stage.produces}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 font-retro-mono text-[11px] font-bold text-[#1F1A17]">
                      {index < AGENT_HANDOFF_CHAIN.length - 1 ? (
                        <ArrowDown size={13} className="text-[#FF6B35] shrink-0" aria-hidden="true" />
                      ) : (
                        <ArrowRight size={13} className="text-[#1F1A17] shrink-0" aria-hidden="true" />
                      )}
                      <span>{stage.passesNext}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </section>
  );
}
