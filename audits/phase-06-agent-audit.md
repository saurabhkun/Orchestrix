# Phase 6 — Three-Agent Workflow Audit

## Agent responsibilities and flow
- **Mastermind** (Agent 1): generates `MastermindStrategy` (theme, description, event_pillars, missed_requirements, recommended_categories, key_milestones, strategy_notes). Honestly labels AI vs deterministic. 
- **Workhorse** (Agent 2): converts strategy → `ExecutionPlan` (budget_categories, tasks with dependency indices, vendor_categories, planning_notes). 
- **Devil's Advocate** (Agent 3): `DevilsAdvocateReview` (verdict, overall_assessment, critical_issues, risks, recommendations, requires_revision). Always enforces PlanForge feasibility: even if verdict="approved", if deterministic issues exist, `requires_revision=True`.

## Trace and provenance
- Every `AgentTraceStep` now carries `is_ai: bool` and `fallback_reason: Optional[str]`. 
  - LLM steps: `is_ai=True, fallback_reason=None` 
  - Deterministic fallback steps: `is_ai=False, fallback_reason="Groq unavailable"` / model 404 / etc.
- Frontend `AgentWorkflowPanel` renders an **AI** or **Deterministic** badge per step and shows the reason inline.
- Partial AI (mixed steps) shows a **Banner**: "Plan generated with mixed AI and deterministic checks. Some steps used fallback templates."

## Revision loop transparency
- `revision_rounds` shown in the summary header.
- Each `AgentTraceStep` with status=`revised` carries `changes_made: List[str]` — visible in the trace card.
- When `should_revise` is true, the frontend shows: "Revision #{N}: Workhorse adjusted budget categories and re-reviewed Devil's Advocate feedback."

## Frontend agent display improvements
- Per-agent role, round, status badge (completed / flagged / revised / fallback).
- Expandable/collapsible findings and feedback blocks (`step.findings` and `step.feedback`).
- `step.changes_made` listed under the revision summary.
- If Groq failed partway, a yellow banner appears: "Plan generated with mixed AI and deterministic checks. Some steps used fallback templates."
- Verdict banner updated to reflect whether PlanForge or LLM was authoritative.

## Reliability checks
- No agent step silently truncated >4 findings (now expandable).
- No "Executed live via Groq" claim when deterministic fallback produced a step.
- PlanForge is the authoritative gate; if it says infeasible, no LLM approval can override it.
