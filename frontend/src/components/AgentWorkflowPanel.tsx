import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { AgentWorkflow, RiskItem } from '../api/types';
import { Badge } from '@/components/ui/8bit/badge';
import { Card } from '@/components/ui/8bit/card';

interface AgentWorkflowPanelProps {
  workflow: AgentWorkflow | null | undefined;
  validation?: Record<string, unknown> | null;
  isAiGenerated?: boolean;
  estimatedNotice?: string;
  compact?: boolean;
}

const SEVERITY_ORDER: Record<string, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

function normalizeSeverity(raw: string): 'critical' | 'high' | 'medium' | 'low' {
  const s = (raw || '').toLowerCase();
  if (s === 'critical') return 'critical';
  if (s === 'high') return 'high';
  if (s === 'medium') return 'medium';
  return 'low';
}

function severityVariant(severity: string): 'destructive' | 'default' | 'outline' {
  const s = normalizeSeverity(severity);
  if (s === 'critical' || s === 'high') return 'destructive';
  if (s === 'medium') return 'default';
  return 'outline';
}

function traceStatusVariant(status: string): 'destructive' | 'default' | 'secondary' | 'success' | 'outline' {
  switch ((status || '').toLowerCase()) {
    case 'flagged':
      return 'destructive';
    case 'revised':
      return 'default';
    case 'fallback':
      return 'secondary';
    case 'completed':
    case 'approved':
      return 'success';
    default:
      return 'outline';
  }
}

export default function AgentWorkflowPanel({
  workflow,
  validation,
  isAiGenerated = false,
  estimatedNotice,
  compact = false,
}: AgentWorkflowPanelProps) {
  const [traceExpanded, setTraceExpanded] = useState(!compact);
  const [notesExpanded, setNotesExpanded] = useState(false);

  if (!workflow) {
    return null;
  }

  const trace = workflow.agent_trace || [];
  const usedFallback =
    !isAiGenerated || trace.some((step) => (step.status || '').toLowerCase() === 'fallback');

  // Deduplicate and sort risks highest severity first
  const rawRisks: RiskItem[] = [
    ...(workflow.unresolved_risks || []),
    ...(workflow.final_review?.risks || []),
  ];
  const uniqueRiskMap = new Map<string, RiskItem>();
  for (const risk of rawRisks) {
    const key = `${risk.title || ''}|${risk.description || ''}`.trim().toLowerCase();
    if (!key || key === '|') continue;
    const prev = uniqueRiskMap.get(key);
    if (!prev || SEVERITY_ORDER[normalizeSeverity(risk.severity)] < SEVERITY_ORDER[normalizeSeverity(prev.severity)]) {
      uniqueRiskMap.set(key, risk);
    }
  }
  const sortedRisks = Array.from(uniqueRiskMap.values()).sort(
    (a, b) => SEVERITY_ORDER[normalizeSeverity(a.severity)] - SEVERITY_ORDER[normalizeSeverity(b.severity)]
  );

  const recommendations =
    workflow.recommendations || workflow.final_review?.recommendations || [];
  const missedRequirements = workflow.strategy?.missed_requirements || [];
  const isFeasible = validation?.is_feasible !== false;
  const overallStatus = String(
    validation?.overall_status || (isFeasible ? 'feasible' : 'infeasible')
  );
  const verdict =
    workflow.final_review?.verdict || (isFeasible ? 'approved' : 'critical_risks');
  const verdictLabel = verdict.replace(/_/g, ' ');
  const assessment = workflow.final_review?.overall_assessment;

  return (
    <div className="space-y-5">
      {/* 1. Verdict & Highest-Severity Risks */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b-2 border-[#1F1A17]">
          <div className="space-y-1 min-w-0">
            <h2 className="font-pixel text-[22px] font-bold text-[#1F1A17] leading-tight">
              Verdict and risks
            </h2>
            {assessment && (
              <p className="font-retro-body text-sm text-[#4D433C] leading-relaxed">
                {assessment}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Badge
              variant={
                verdict === 'approved'
                  ? 'success'
                  : verdict === 'needs_revision'
                  ? 'default'
                  : 'destructive'
              }
              font="mono"
            >
              Review: {verdictLabel}
            </Badge>
            <Badge variant={isFeasible ? 'success' : 'destructive'} font="mono">
              Constraints: {overallStatus}
            </Badge>
            {typeof workflow.revision_rounds === 'number' && (
              <Badge variant="outline" font="mono">
                {workflow.revision_rounds} revision round{workflow.revision_rounds === 1 ? '' : 's'}
              </Badge>
            )}
          </div>
        </div>

        {/* Deterministic fallback disclosure */}
        {usedFallback && (
          <div
            role="status"
            className="bg-[#EADEC9] px-3.5 py-2.5 text-xs font-retro-body text-[#1F1A17]"
          >
            <span className="font-retro-mono font-bold uppercase mr-2">Deterministic fallback:</span>
            Live model synthesis was unavailable, so rule-based templates and deterministic constraint checks produced this draft.
          </div>
        )}

        {/* Sorted Risks */}
        {sortedRisks.length === 0 ? (
          <p className="font-retro-body text-sm text-[#1F1A17] py-1">
            No unresolved risks flagged after the final review.
          </p>
        ) : (
          <ul className="divide-y divide-[#1F1A17]/20">
            {sortedRisks.map((risk, idx) => (
              <li key={`${risk.title}-${idx}`} className="py-3 first:pt-0 last:pb-0 space-y-1">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-retro-body text-sm font-bold text-[#1F1A17]">
                    {risk.title}
                  </p>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {risk.category && (
                      <Badge variant="outline" font="mono">
                        {risk.category}
                      </Badge>
                    )}
                    <Badge variant={severityVariant(risk.severity)} font="mono">
                      {normalizeSeverity(risk.severity)}
                    </Badge>
                  </div>
                </div>
                {risk.description && (
                  <p className="font-retro-body text-xs text-[#4D433C] leading-relaxed">
                    {risk.description}
                  </p>
                )}
                {risk.mitigation && (
                  <p className="font-retro-body text-xs text-[#1F1A17]">
                    <span className="font-bold">Action:</span> {risk.mitigation}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}

        {/* Estimates are unverified notice */}
        <div className="border-t-2 border-[#1F1A17]/20 pt-3 text-xs font-retro-body text-[#4D433C]">
          <span className="font-retro-mono font-bold uppercase text-[#1F1A17] mr-1.5">
            Estimates notice:
          </span>
          {estimatedNotice ||
            'Budget estimates, vendor suggestions and prices are unverified. Deterministic checks validate only your numbers, mandatory expenses and task dependencies.'}
        </div>
      </Card>

      {/* 2. Agent Handoff Trace (sequential chain, not three identical cards) */}
      {trace.length > 0 && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b-2 border-[#1F1A17]">
            <div>
              <h3 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                Agent handoff trace
              </h3>
              <p className="font-retro-mono text-xs text-[#4D433C] mt-1">
                Mastermind frames strategy, Workhorse builds schedules and budgets, Devil&apos;s Advocate reviews risks ({trace.length} recorded step{trace.length === 1 ? '' : 's'})
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTraceExpanded((prev) => !prev)}
              className="font-retro-mono text-xs font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] inline-flex items-center gap-1 cursor-pointer shrink-0"
              aria-expanded={traceExpanded}
            >
              {traceExpanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
              <span>{traceExpanded ? 'Collapse trace' : 'Show trace'}</span>
            </button>
          </div>

          {traceExpanded && (
            <ol className="divide-y divide-[#1F1A17]/20">
              {trace.map((step, idx) => (
                <li
                  key={`${step.agent}-${step.round}-${idx}`}
                  className="py-3.5 first:pt-0 last:pb-0 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-2 min-w-0">
                      <span className="font-retro-mono text-xs font-bold text-[#4D433C]">
                        Step {idx + 1}
                      </span>
                      <span className="font-retro-body text-sm font-bold text-[#1F1A17]">
                        {step.agent}
                      </span>
                      <span className="font-retro-mono text-xs text-[#4D433C]">
                        {step.role}, round {step.round}
                      </span>
                    </div>

                    <Badge variant={traceStatusVariant(step.status)} font="mono">
                      {step.status}
                    </Badge>
                  </div>

                  <p className="font-retro-body text-sm text-[#1F1A17] leading-relaxed">
                    {step.summary}
                  </p>

                  {step.findings && step.findings.length > 0 && (
                    <div className="text-xs font-retro-body text-[#4D433C]">
                      <span className="font-bold text-[#1F1A17]">Output passed forward: </span>
                      {step.findings.join('; ')}
                    </div>
                  )}

                  {step.feedback && step.feedback.length > 0 && (
                    <div className="bg-[#FDE6E2] px-3 py-2 text-xs font-retro-body text-[#1F1A17]">
                      <span className="font-bold text-[#D93A2B]">Review feedback: </span>
                      {step.feedback.join('; ')}
                    </div>
                  )}

                  {step.changes_made && step.changes_made.length > 0 && (
                    <div className="bg-[#EADEC9] px-3 py-2 text-xs font-retro-body text-[#1F1A17]">
                      <span className="font-bold">Revision applied: </span>
                      {step.changes_made.join('; ')}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </Card>
      )}

      {/* 3. Collapsible Recommendations & Overlooked Requirements */}
      {(recommendations.length > 0 || missedRequirements.length > 0) && (
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
              Recommendations and overlooked items ({recommendations.length + missedRequirements.length})
            </h3>
            <button
              type="button"
              onClick={() => setNotesExpanded((prev) => !prev)}
              className="font-retro-mono text-xs font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] inline-flex items-center gap-1 cursor-pointer shrink-0"
              aria-expanded={notesExpanded}
            >
              {notesExpanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
              <span>{notesExpanded ? 'Hide detail' : 'Show detail'}</span>
            </button>
          </div>

          {notesExpanded && (
            <div className="pt-3 border-t-2 border-[#1F1A17]/20 grid grid-cols-1 md:grid-cols-2 gap-5">
              {recommendations.length > 0 && (
                <div className="space-y-2">
                  <p className="font-retro-mono text-xs font-bold uppercase text-[#1F1A17]">
                    Recommendations
                  </p>
                  <ul className="space-y-1.5 list-disc list-inside text-xs font-retro-body text-[#4D433C]">
                    {recommendations.map((rec, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {rec}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {missedRequirements.length > 0 && (
                <div className="space-y-2">
                  <p className="font-retro-mono text-xs font-bold uppercase text-[#1F1A17]">
                    Mastermind overlooked items
                  </p>
                  <ul className="space-y-1.5 list-disc list-inside text-xs font-retro-body text-[#4D433C]">
                    {missedRequirements.map((item, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
