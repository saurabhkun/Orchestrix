import {
  Brain,
  Wrench,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Lightbulb,
  Info,
  RefreshCw,
} from 'lucide-react';
import type { AgentWorkflow, RiskItem } from '../api/types';

interface AgentWorkflowPanelProps {
  workflow: AgentWorkflow | null | undefined;
  validation?: Record<string, any> | null;
  isAiGenerated?: boolean;
  estimatedNotice?: string;
  compact?: boolean;
}

function getAgentMeta(agentName: string) {
  const lower = agentName.toLowerCase();
  if (lower.includes('mastermind')) {
    return {
      icon: Brain,
      accent: 'bg-[#E8F5F1] text-[#164B3D] border-[#CCE4DA]',
      subtitle: 'Planning the event',
    };
  }
  if (lower.includes('workhorse')) {
    return {
      icon: Wrench,
      accent: 'bg-[#EEF3F7] text-[#17252B] border-[#D6E0E8]',
      subtitle: 'Building the execution plan',
    };
  }
  return {
    icon: ShieldAlert,
    accent: 'bg-amber-50 text-amber-800 border-amber-200',
    subtitle: 'Reviewing risks',
  };
}

function severityBadgeClass(severity: string) {
  switch ((severity || '').toLowerCase()) {
    case 'critical':
      return 'bg-rose-100 text-rose-800 border-rose-200';
    case 'high':
      return 'bg-orange-100 text-orange-800 border-orange-200';
    case 'medium':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    default:
      return 'bg-gray-100 text-gray-700 border-gray-200';
  }
}

export default function AgentWorkflowPanel({
  workflow,
  validation,
  isAiGenerated = false,
  estimatedNotice,
  compact = false,
}: AgentWorkflowPanelProps) {
  if (!workflow) {
    return null;
  }

  const trace = workflow.agent_trace || [];
  const risks: RiskItem[] = workflow.unresolved_risks || workflow.final_review?.risks || [];
  const recommendations = workflow.recommendations || workflow.final_review?.recommendations || [];
  const missedRequirements = workflow.strategy?.missed_requirements || [];
  const isFeasible = validation?.is_feasible !== false;
  const verdict = workflow.final_review?.verdict || (isFeasible ? 'approved' : 'critical_risks');

  return (
    <div className="space-y-4">
      {/* Three-Agent Collaboration Summary Header */}
      <div className="bg-white rounded-2xl border border-[#E2E6DC] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#17252B]">
              Three-Agent Collaboration Workflow
            </h4>
            <p className="text-[11px] text-[#66717A] mt-0.5">
              {isAiGenerated
                ? 'Executed live via Groq LLM across Mastermind, Workhorse & Devil’s Advocate'
                : 'Executed via deterministic 3-stage fallback (Groq unavailable or unconfigured)'}
              {typeof workflow.revision_rounds === 'number' && (
                <> · {workflow.revision_rounds} revision round(s)</>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${
                verdict === 'approved'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : verdict === 'needs_revision'
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {verdict === 'approved' ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
              Reviewer: {verdict.replace('_', ' ')}
            </span>

            <span
              className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${
                isFeasible
                  ? 'bg-[#E5EFE8] text-[#164B3D] border-[#CCE4DA]'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              Verified Constraints: {String(validation?.overall_status || (isFeasible ? 'feasible' : 'infeasible'))}
            </span>
          </div>
        </div>

        {/* 3 Agent Role Overview Cards */}
        {!compact && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {[
              { name: 'Mastermind', role: 'Event Strategist', desc: 'Planning the event & spotting gaps' },
              { name: 'Workhorse', role: 'Execution Planner', desc: 'Building schedule, budget & dependencies' },
              { name: "Devil's Advocate", role: 'Critical Reviewer', desc: 'Auditing risks & forcing revisions' },
            ].map((card) => {
              const meta = getAgentMeta(card.name);
              const Icon = meta.icon;
              return (
                <div
                  key={card.name}
                  className="rounded-xl border border-[#E2E6DC] bg-[#FAF9F5] p-3 flex items-start gap-2.5"
                >
                  <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${meta.accent}`}>
                    <Icon size={15} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#17252B]">{card.name}</div>
                    <div className="text-[10px] font-semibold text-[#164B3D]">{card.role}</div>
                    <div className="text-[11px] text-[#66717A] mt-0.5">{card.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Actual Execution Trace */}
        {trace.length > 0 && (
          <div className="space-y-2 pt-1">
            {trace.map((step, idx) => {
              const meta = getAgentMeta(step.agent);
              const Icon = meta.icon;
              return (
                <div
                  key={`${step.agent}-${step.round}-${idx}`}
                  className="rounded-xl border border-[#E2E6DC] bg-[#FAF9F5]/70 p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`w-6 h-6 rounded-lg border flex items-center justify-center ${meta.accent}`}>
                        <Icon size={13} />
                      </span>
                      <span className="text-xs font-bold text-[#17252B]">
                        {step.agent}
                      </span>
                      <span className="text-[11px] text-[#66717A]">
                        ({step.role} · Round {step.round})
                      </span>
                    </div>

                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                        step.status === 'flagged'
                          ? 'bg-rose-100 text-rose-700'
                          : step.status === 'revised'
                          ? 'bg-amber-100 text-amber-800'
                          : step.status === 'fallback'
                          ? 'bg-gray-200 text-gray-700'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {step.status === 'revised' && <RefreshCw size={10} />}
                      {step.status}
                    </span>
                  </div>

                  <p className="text-xs text-[#17252B] leading-relaxed">{step.summary}</p>

                  {step.findings && step.findings.length > 0 && (
                    <div className="text-[11px] text-[#66717A]">
                      <span className="font-semibold text-[#17252B]">Findings: </span>
                      {step.findings.slice(0, 4).join(' • ')}
                    </div>
                  )}

                  {step.feedback && step.feedback.length > 0 && (
                    <div className="text-[11px] text-rose-800 bg-rose-50/70 border border-rose-100 rounded-lg px-2.5 py-1.5">
                      <span className="font-bold">Review Feedback: </span>
                      {step.feedback.join(' • ')}
                    </div>
                  )}

                  {step.changes_made && step.changes_made.length > 0 && (
                    <div className="text-[11px] text-[#164B3D] bg-[#E5EFE8]/70 border border-[#CCE4DA] rounded-lg px-2.5 py-1.5">
                      <span className="font-bold">Changes Made After Review: </span>
                      {step.changes_made.join(' • ')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Critical Risks & Recommendations */}
      {(risks.length > 0 || recommendations.length > 0 || missedRequirements.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Critical Risks */}
          <div className="bg-white rounded-2xl border border-[#E2E6DC] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#17252B] flex items-center gap-1.5">
                <AlertTriangle size={14} className="text-amber-600" />
                <span>Critical & Unresolved Risks ({risks.length})</span>
              </h4>
            </div>
            {risks.length === 0 ? (
              <p className="text-xs text-[#66717A] py-2">No unresolved risks flagged.</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {risks.map((risk, idx) => (
                  <div key={idx} className="rounded-xl border border-[#E2E6DC] bg-[#FAF9F5] p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#17252B]">{risk.title}</span>
                      <span
                        className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full border shrink-0 ${severityBadgeClass(
                          risk.severity,
                        )}`}
                      >
                        {risk.severity}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#66717A] leading-snug">{risk.description}</p>
                    {risk.mitigation && (
                      <p className="text-[11px] text-[#164B3D] font-medium">
                        Mitigation: {risk.mitigation}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recommendations & Missed Requirements */}
          <div className="bg-white rounded-2xl border border-[#E2E6DC] p-4 space-y-3">
            {recommendations.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#17252B] flex items-center gap-1.5">
                  <Lightbulb size={14} className="text-[#164B3D]" />
                  <span>Agent Recommendations</span>
                </h4>
                <ul className="space-y-1 text-xs text-[#66717A] list-disc list-inside">
                  {recommendations.map((rec, idx) => (
                    <li key={idx} className="leading-snug">
                      {rec}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {missedRequirements.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-[#E2E6DC]">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#164B3D]">
                  Mastermind: Overlooked Requirements
                </h4>
                <ul className="space-y-1 text-[11px] text-[#66717A] list-disc list-inside">
                  {missedRequirements.map((item, idx) => (
                    <li key={idx} className="leading-snug">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Estimate vs Verified Information Notice */}
      <div className="rounded-xl border border-[#CCE4DA] bg-[#E5EFE8]/60 px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-[#164B3D]">
        <Info size={14} className="shrink-0 mt-0.5" />
        <span>
          <strong>Estimated vs. Verified:</strong>{' '}
          {estimatedNotice ||
            'Budget allocations and vendor suggestions are illustrative estimates; vendor availability and confirmed prices are not verified. Deterministic budget and schedule checks are verified by backend validation.'}
        </span>
      </div>
    </div>
  );
}
