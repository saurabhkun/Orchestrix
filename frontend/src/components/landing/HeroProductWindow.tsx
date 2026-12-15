import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, Calendar, Check, Lock } from 'lucide-react';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Progress } from '@/components/ui/8bit/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/8bit/tabs';
import PixelTransition from '@/components/ui/PixelTransition';
import { HERO_SAMPLE_EVENT } from '../../data/landingContent';

type ProductTab = 'budget' | 'timeline' | 'risks';

export default function HeroProductWindow() {
  const [activeTab, setActiveTab] = useState<ProductTab>('budget');
  const [mitigatedPreview, setMitigatedPreview] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  return (
    <div id="product" className="scroll-mt-20 w-full">
      <Card className="bg-[#FBF5E9] border-2 border-[#1F1A17] shadow-[6px_6px_0_0_#1F1A17] overflow-hidden">
        {/* Retro Window Titlebar */}
        <div className="px-4 sm:px-6 py-3 bg-[#EADEC9] border-b-2 border-[#1F1A17] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="hidden sm:flex items-center gap-1.5 shrink-0" aria-hidden="true">
              <span className="w-3.5 h-3.5 bg-[#FF6B35] border-2 border-[#1F1A17] block" />
              <span className="w-3.5 h-3.5 bg-[#B8A1FF] border-2 border-[#1F1A17] block" />
              <span className="w-3.5 h-3.5 bg-[#A8D5A2] border-2 border-[#1F1A17] block" />
            </div>

            <div className="min-w-0">
              <h2 className="font-retro-body text-[20px] sm:text-[24px] font-bold text-[#1F1A17] leading-none truncate">
                {HERO_SAMPLE_EVENT.title}
              </h2>
              <p className="font-retro-body text-[13px] sm:text-[14px] font-medium text-[#4D433C] tabular-nums mt-1">
                {HERO_SAMPLE_EVENT.meta}
              </p>
            </div>
          </div>

          <Badge variant="secondary" font="mono" className="shrink-0">
            {HERO_SAMPLE_EVENT.badge}
          </Badge>
        </div>

        {/* Interactive Tabbed Workspace */}
        <Tabs
          value={activeTab}
          onValueChange={(next) => {
            if (next === 'budget' || next === 'timeline' || next === 'risks') {
              setActiveTab(next);
            }
          }}
          className="w-full"
        >
          <div className="px-4 sm:px-6 pt-3 pb-3 bg-[#F3E9D7] border-b-2 border-[#1F1A17] flex flex-wrap items-center justify-between gap-3">
            <TabsList>
              <TabsTrigger value="budget">Budget</TabsTrigger>
              <TabsTrigger value="timeline">Timeline</TabsTrigger>
              <TabsTrigger value="risks">Risks</TabsTrigger>
            </TabsList>

            <span className="font-retro-mono text-xs font-bold px-2.5 py-1 bg-[#A8D5A2] text-[#1F1A17] border-2 border-[#1F1A17] inline-flex items-center gap-1.5">
              <Check size={12} strokeWidth={3} aria-hidden="true" />
              Deterministic checks: PASS
            </span>
          </div>

          {/* Tab 1: Budget */}
          <TabsContent value="budget" className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-retro-body text-[13px] font-bold uppercase text-[#1F1A17]">
                Category budget allocation
              </span>
              <span className="font-retro-body text-[13px] font-medium text-[#4D433C] tabular-nums">
                40% mandatory, 60% variable
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {HERO_SAMPLE_EVENT.budgetCategories.map((cat) => {
                const isMandatory = cat.type === 'Mandatory';
                return (
                  <div
                    key={cat.id}
                    className="border-2 border-[#1F1A17] bg-[#F3E9D7] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-retro-body text-[14px] font-bold text-[#1F1A17] leading-snug">
                        {cat.label}
                      </span>
                      <span
                        className={`font-retro-mono text-xs font-bold uppercase px-1.5 py-0.5 border border-[#1F1A17] inline-flex items-center gap-1 shrink-0 ${
                          isMandatory
                            ? 'bg-[#FF6B35] text-[#1F1A17]'
                            : 'bg-[#FBF5E9] text-[#1F1A17]'
                        }`}
                      >
                        {isMandatory && <Lock size={10} aria-hidden="true" />}
                        {cat.type}
                      </span>
                    </div>

                    <Progress
                      value={cat.percentage}
                      variant="retro"
                      progressBg={cat.barClass}
                      aria-label={`${cat.label}: ${cat.percentage}%`}
                    />

                    <div className="flex items-baseline justify-between font-stat-value text-sm text-[#1F1A17]">
                      <span className="font-bold">{cat.amountFormatted}</span>
                      <span className="font-medium text-[#4D433C]">{cat.percentage}%</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t-2 border-[#1F1A17] font-stat-value text-sm">
              <span className="font-bold text-[#1F1A17]">Total allocated budget</span>
              <span className="font-bold text-[#1F1A17] bg-[#A8D5A2] border-2 border-[#1F1A17] px-2.5 py-0.5">
                {HERO_SAMPLE_EVENT.budgetTotalFormatted}
              </span>
            </div>

            {/* Explanatory pop-in risk alert banner (once) */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.24, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
              className="border-2 border-[#1F1A17] border-l-[6px] border-l-[#D93A2B] bg-[#FDE6E2] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  size={16}
                  className="text-[#D93A2B] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p className="font-retro-body text-[13px] sm:text-[14px] font-bold text-[#1F1A17]">
                  Risk flagged: {HERO_SAMPLE_EVENT.riskFlag.flagged}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('risks')}
                className="font-retro-body text-xs font-bold uppercase text-[#1F1A17] underline underline-offset-4 hover:text-[#B42318] shrink-0 cursor-pointer self-start sm:self-center"
              >
                Inspect mitigation
              </button>
            </motion.div>
          </TabsContent>

          {/* Tab 2: Timeline */}
          <TabsContent value="timeline" className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-retro-body text-[13px] font-bold uppercase text-[#1F1A17]">
                Dependency-ordered execution queue
              </span>
              <span className="font-retro-body text-[13px] font-medium text-[#4D433C] tabular-nums">
                3 tasks, DAG validated
              </span>
            </div>

            <ol className="space-y-3">
              {HERO_SAMPLE_EVENT.tasks.map((task) => (
                <li
                  key={task.step}
                  className="border-2 border-[#1F1A17] bg-[#F3E9D7] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start sm:items-center gap-3">
                    <span className="font-retro-mono text-xs font-bold w-8 h-8 bg-[#B8A1FF] text-[#1F1A17] border-2 border-[#1F1A17] flex items-center justify-center shrink-0">
                      0{task.step}
                    </span>
                    <div>
                      <p className="font-retro-body text-[14px] font-bold text-[#1F1A17]">
                        {task.title}
                      </p>
                      <span className="font-retro-body text-[13px] font-medium text-[#4D433C]">
                        {task.dependency}
                      </span>
                    </div>
                  </div>

                  <span className="font-retro-body text-xs font-bold px-2.5 py-1 bg-[#FBF5E9] border-2 border-[#1F1A17] text-[#1F1A17] inline-flex items-center gap-1.5 self-start sm:self-center shrink-0 tabular-nums">
                    <Calendar size={12} aria-hidden="true" />
                    {task.window}
                  </span>
                </li>
              ))}
            </ol>
          </TabsContent>

          {/* Tab 3: Risks */}
          <TabsContent value="risks" className="p-4 sm:p-6 space-y-4">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.22 }}
              className="border-2 border-[#1F1A17] border-l-[6px] border-l-[#D93A2B] bg-[#FDE6E2] p-4 space-y-2"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle size={16} className="text-[#B42318]" aria-hidden="true" />
                <span className="font-retro-mono text-xs font-bold uppercase text-[#B42318]">
                  Devil&apos;s Advocate alert
                </span>
              </div>
              <p className="font-retro-body text-[14px] sm:text-[15px] font-bold text-[#1F1A17]">
                Risk flagged: {HERO_SAMPLE_EVENT.riskFlag.flagged}
              </p>
              <p className="font-retro-body text-[14px] text-[#1F1A17]">
                <span className="font-bold">Suggested mitigation:</span>{' '}
                {HERO_SAMPLE_EVENT.riskFlag.mitigation}
              </p>
            </motion.div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-retro-body text-[13px] font-semibold text-[#4D433C]">
                  Interactive revision preview
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant={mitigatedPreview ? 'success' : 'secondary'}
                  onClick={() => setMitigatedPreview((prev) => !prev)}
                >
                  {mitigatedPreview ? 'Show flagged draft' : 'Apply mitigation preview'}
                </Button>
              </div>

              <PixelTransition
                active={mitigatedPreview}
                onActiveChange={setMitigatedPreview}
                gridSize={14}
                pixelColor="#1F1A17"
                pattern="dither"
                animationStepDuration={0.22}
                trigger="click"
                className="border-2 border-[#1F1A17] cursor-pointer"
                firstContent={
                  <div className="p-4 bg-[#FBF5E9] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="font-retro-mono text-xs font-bold uppercase text-[#B42318]">
                        BEFORE: UNBUFFERED SCHEDULE
                      </span>
                      <p className="font-retro-body text-[14px] font-bold text-[#1F1A17] mt-0.5">
                        AV setup lands on guest arrival day (0h buffer)
                      </p>
                    </div>
                    <Badge variant="destructive" font="mono">
                      HIGH RISK
                    </Badge>
                  </div>
                }
                secondContent={
                  <div className="p-4 bg-[#A8D5A2] flex flex-col sm:flex-row sm:items-center justify-between gap-2 h-full">
                    <div>
                      <span className="font-retro-mono text-xs font-bold uppercase text-[#1F1A17]">
                        AFTER: REVISED TIMELINE
                      </span>
                      <p className="font-retro-body text-[14px] font-bold text-[#1F1A17] mt-0.5">
                        AV setup shifted 3 days earlier. {HERO_SAMPLE_EVENT.riskFlag.replanCheck}
                      </p>
                    </div>
                    <Badge variant="outline" font="mono">
                      PASS
                    </Badge>
                  </div>
                }
              />
            </div>
          </TabsContent>
        </Tabs>
      </Card>
    </div>
  );
}
