"""
Three-Agent Event Planning Orchestrator for Orchestrix AI.

Collaborating Agents:
1. Mastermind (Event Strategist) — analyzes requirements, identifies blind spots & pillars.
2. Workhorse (Execution Planner) — converts strategy into tasks, dependencies, timeline,
   budget allocations, and unconfirmed vendor resource suggestions.
3. Devil's Advocate (Critical Reviewer) — independently audits budget overruns,
   underestimates, timeline/dependency issues, guest-count risks, and operational gaps.

Collaboration Workflow:
- Mastermind -> Workhorse (Round 1) -> Devil's Advocate Review
- If revision is required, Workhorse revises using Devil's Advocate feedback and
  Devil's Advocate re-reviews, up to a maximum of 2 revision attempts.
- Deterministic PlanForgeValidator always acts as the authoritative feasibility gate.
- Falls back gracefully to deterministic 3-stage synthesis & audit if Groq is
  unavailable or fails.
"""
import json
import logging
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pydantic import BaseModel, Field

from app.planforge.budget_engine import BudgetItem
from app.planforge.scheduling_engine import ScheduleTask
from app.planforge.validator import PlanForgeValidator
from app.services.gemini_service import (
    FALLBACK_TEMPLATES,
    BudgetCategoryAI,
    VendorCategoryAI,
)
from app.services.groq_service import groq_service

logger = logging.getLogger(__name__)

MAX_REVISION_ATTEMPTS = 2
VALID_PRIORITIES = {"low", "medium", "high", "critical"}
VALID_SEVERITIES = {"critical", "high", "medium", "low"}


# ─── Structured Schemas for the Three-Agent Workflow ─────────────────────────

class MastermindStrategy(BaseModel):
    theme: str
    description: str
    event_pillars: List[str] = Field(default_factory=list)
    missed_requirements: List[str] = Field(default_factory=list)
    recommended_categories: List[str] = Field(default_factory=list)
    key_milestones: List[str] = Field(default_factory=list)
    strategy_notes: str = ""


class ExecutionTaskSpec(BaseModel):
    name: str
    description: Optional[str] = None
    priority: str = "medium"
    duration_days: int = 1
    is_milestone: bool = False
    due_date: Optional[str] = None
    depends_on_indices: List[int] = Field(default_factory=list)
    notes: Optional[str] = None


class ExecutionPlan(BaseModel):
    theme: str
    description: str
    budget_categories: List[BudgetCategoryAI]
    tasks: List[ExecutionTaskSpec]
    vendor_categories: List[VendorCategoryAI]
    planning_notes: str = ""


class RiskItem(BaseModel):
    severity: str = "medium"
    category: str = "operations"
    title: str
    description: str
    mitigation: str
    source: str = "devils_advocate"


class DevilsAdvocateReview(BaseModel):
    verdict: str = "needs_revision"  # "approved" | "needs_revision" | "critical_risks"
    overall_assessment: str
    critical_issues: List[str] = Field(default_factory=list)
    risks: List[RiskItem] = Field(default_factory=list)
    recommendations: List[str] = Field(default_factory=list)
    requires_revision: bool = False


class AgentTraceStep(BaseModel):
    agent: str
    role: str
    round: int = 1
    status: str = "completed"  # "completed" | "flagged" | "revised" | "fallback"
    summary: str
    findings: List[str] = Field(default_factory=list)
    feedback: List[str] = Field(default_factory=list)
    changes_made: List[str] = Field(default_factory=list)
    is_ai: bool = True
    fallback_reason: Optional[str] = None


class MultiAgentPlanResult(BaseModel):
    execution_plan: ExecutionPlan
    strategy: MastermindStrategy
    final_review: DevilsAdvocateReview
    agent_trace: List[AgentTraceStep]
    revision_rounds: int = 0
    is_ai_generated: bool = False
    unresolved_risks: List[RiskItem] = Field(default_factory=list)
    recommendations: List[str] = Field(default_factory=list)


# ─── Internal helpers ────────────────────────────────────────────────────────

def _parse_iso_date(value: Optional[str], fallback: date) -> date:
    if not value:
        return fallback
    try:
        return datetime.fromisoformat(value).date()
    except Exception:
        return fallback


def _stagger_deadlines(count: int, event_date_str: str, today: date) -> List[str]:
    event_dt = _parse_iso_date(event_date_str, today + timedelta(days=45))
    days_to_event = (event_dt - today).days
    if days_to_event <= 1:
        return [today.isoformat()] * count

    n = max(count, 1)
    deadlines: List[str] = []
    for i in range(count):
        fraction = (i + 1) / (n + 1)
        offset = max(1, int(days_to_event * fraction))
        target = min(today + timedelta(days=offset), event_dt - timedelta(days=1))
        deadlines.append(target.isoformat())
    return deadlines


def _sanitize_execution_plan(
    plan: ExecutionPlan,
    event_date_str: str,
    today: date,
) -> ExecutionPlan:
    """Normalize task priorities, durations, acyclic dependency indices, and due dates."""
    event_dt = _parse_iso_date(event_date_str, today + timedelta(days=45))
    default_deadlines = _stagger_deadlines(len(plan.tasks), event_date_str, today)

    sanitized_tasks: List[ExecutionTaskSpec] = []
    for idx, task in enumerate(plan.tasks):
        prio = (task.priority or "medium").lower().strip()
        if prio not in VALID_PRIORITIES:
            prio = "medium"
        duration = max(1, int(task.duration_days or 1))
        # Only allow backward references or valid non-self indices; drop invalid/cyclic refs cleanly
        valid_deps = []
        for dep_idx in task.depends_on_indices or []:
            if isinstance(dep_idx, int) and 0 <= dep_idx < len(plan.tasks) and dep_idx != idx and dep_idx not in valid_deps:
                valid_deps.append(dep_idx)

        fallback_due = (
            _parse_iso_date(default_deadlines[idx], event_dt)
            if idx < len(default_deadlines)
            else event_dt
        )
        parsed_due = _parse_iso_date(task.due_date, fallback_due)
        due = parsed_due.isoformat() if task.due_date else fallback_due.isoformat()

        sanitized_tasks.append(
            ExecutionTaskSpec(
                name=task.name.strip() or f"Task {idx + 1}",
                description=task.description,
                priority=prio,
                duration_days=duration,
                is_milestone=bool(task.is_milestone),
                due_date=due,
                depends_on_indices=valid_deps,
                notes=task.notes,
            )
        )

    sanitized_categories: List[BudgetCategoryAI] = []
    for cat in plan.budget_categories:
        sanitized_categories.append(
            BudgetCategoryAI(
                name=cat.name.strip() or "General",
                allocated_amount=max(0.0, float(cat.allocated_amount or 0.0)),
                is_mandatory=bool(cat.is_mandatory),
                is_fixed=bool(cat.is_fixed),
                notes=cat.notes,
            )
        )

    sanitized_vendors: List[VendorCategoryAI] = []
    for vendor in plan.vendor_categories:
        note = (vendor.notes or "").strip()
        if "estimate" not in note.lower() and "unconfirmed" not in note.lower():
            note = f"{note} (Estimated resource suggestion — availability & pricing unconfirmed)".strip()
        sanitized_vendors.append(
            VendorCategoryAI(
                category=vendor.category.strip() or "Vendor",
                notes=note,
                estimated_cost=vendor.estimated_cost,
            )
        )

    return ExecutionPlan(
        theme=plan.theme.strip() or "Event Plan",
        description=plan.description.strip() or "Structured event plan.",
        budget_categories=sanitized_categories,
        tasks=sanitized_tasks,
        vendor_categories=sanitized_vendors,
        planning_notes=plan.planning_notes,
    )


def _audit_plan_deterministically(
    plan: ExecutionPlan,
    *,
    total_budget: float,
    guest_count: int,
    event_type: str,
    event_date_str: str,
    mandatory_expenses: Optional[List[Dict[str, Any]]],
    today: date,
) -> Tuple[Dict[str, Any], List[str], List[RiskItem]]:
    """Run PlanForge + operational heuristics as the authoritative audit."""
    budget_items = [
        BudgetItem(
            id=f"cat_{idx}",
            name=cat.name,
            amount=cat.allocated_amount,
            is_mandatory=cat.is_mandatory,
            is_fixed=cat.is_fixed,
        )
        for idx, cat in enumerate(plan.budget_categories)
    ]
    schedule_tasks = [
        ScheduleTask(
            id=f"task_{idx}",
            name=task.name,
            duration_days=task.duration_days,
            due_date=_parse_iso_date(task.due_date, today) if task.due_date else None,
            dependency_ids=[f"task_{dep}" for dep in task.depends_on_indices],
            is_milestone=task.is_milestone,
        )
        for idx, task in enumerate(plan.tasks)
    ]

    event_dt = _parse_iso_date(event_date_str, today + timedelta(days=45))
    validator = PlanForgeValidator()
    validation = validator.validate_plan(
        total_budget=total_budget,
        budget_items=budget_items,
        tasks=schedule_tasks,
        event_date=event_dt,
        today=today,
    )
    validation_dict = validator.to_dict(validation)

    issues: List[str] = list(validation.violations)
    risks: List[RiskItem] = []

    if not validation.budget_result.is_feasible:
        risks.append(
            RiskItem(
                severity="critical",
                category="budget",
                title="Mandatory/Fixed Budget Shortfall",
                description=validation.budget_result.explanation,
                mitigation="Increase total budget or reduce non-essential fixed commitments.",
                source="planforge",
            )
        )

    if not validation.scheduling_result.is_feasible:
        risks.append(
            RiskItem(
                severity="critical",
                category="timeline",
                title="Schedule & Deadline Conflicts Detected",
                description=validation.scheduling_result.explanation,
                mitigation="Compress task durations, parallelize independent tasks, or extend target event date.",
                source="planforge",
            )
        )

    allocated_sum = sum(cat.allocated_amount for cat in plan.budget_categories)
    if allocated_sum > total_budget + 0.01:
        overrun = allocated_sum - total_budget
        issues.append(
            f"Allocated categories total ₹{allocated_sum:,.0f}, exceeding total budget ₹{total_budget:,.0f} by ₹{overrun:,.0f}."
        )
        risks.append(
            RiskItem(
                severity="high",
                category="budget",
                title="Category Over-Allocation",
                description=f"Category allocations exceed the ceiling budget by ₹{overrun:,.0f}.",
                mitigation="Scale down discretionary categories so total allocations stay within total_budget.",
                source="planforge",
            )
        )

    # Check mandatory expenses representation
    if mandatory_expenses:
        cat_names_lower = [c.name.lower() for c in plan.budget_categories]
        for exp in mandatory_expenses:
            exp_name = str(exp.get("name") or "").strip()
            exp_amt = float(exp.get("amount") or 0)
            if not exp_name:
                continue
            matched = any(exp_name.lower() in cname or cname in exp_name.lower() for cname in cat_names_lower)
            if not matched:
                issues.append(
                    f"Mandatory expense '{exp_name}' (₹{exp_amt:,.0f}) is missing as a dedicated mandatory budget category."
                )
                risks.append(
                    RiskItem(
                        severity="high",
                        category="budget",
                        title=f"Missing Mandatory Expense: {exp_name}",
                        description=f"User-specified mandatory cost '{exp_name}' (₹{exp_amt:,.0f}) is not explicitly locked in the budget breakdown.",
                        mitigation=f"Add '{exp_name}' with ₹{exp_amt:,.0f} marked is_mandatory=true and is_fixed=true.",
                        source="planforge",
                    )
                )

    # Check contingency buffer
    has_contingency = any(
        any(k in c.name.lower() for k in ("contingency", "buffer", "miscellaneous", "reserve"))
        for c in plan.budget_categories
    )
    if not has_contingency and total_budget > 0:
        issues.append("No contingency or reserve budget category is included for unexpected price hikes.")
        risks.append(
            RiskItem(
                severity="medium",
                category="budget",
                title="Missing Contingency Buffer",
                description="No reserve allocation exists for last-minute vendor surcharges or guest additions.",
                mitigation="Reserve 5–10% of the budget in a Contingency/Reserve category.",
                source="planforge",
            )
        )

    # Check per-guest budget adequacy (heuristic)
    per_guest = total_budget / max(guest_count, 1)
    min_per_guest = 500.0 if event_type in ("wedding", "corporate") else 250.0
    if per_guest < min_per_guest:
        risks.append(
            RiskItem(
                severity="high",
                category="guests",
                title="Tight Per-Guest Budget Ratio",
                description=(
                    f"Estimated per-guest budget is ₹{per_guest:,.0f} across {guest_count} guests, "
                    f"which is tight for a {event_type.replace('_', ' ')} event."
                ),
                mitigation="Trim guest count, prioritize essential catering/venue spend, or increase budget.",
                source="planforge",
            )
        )

    # Check task dependencies
    if len(plan.tasks) >= 3 and all(len(t.depends_on_indices) == 0 for t in plan.tasks):
        issues.append("Tasks have no dependency links defined; execution sequence risks bottlenecking.")
        risks.append(
            RiskItem(
                severity="medium",
                category="dependencies",
                title="Missing Task Dependencies",
                description="All tasks are independent with no prerequisite sequencing.",
                mitigation="Link downstream tasks (catering, invitations, setup) to prerequisite milestones (venue booking).",
                source="planforge",
            )
        )

    return validation_dict, issues, risks


def _summarize_plan_diff(prev: ExecutionPlan, curr: ExecutionPlan) -> List[str]:
    changes: List[str] = []
    prev_total = sum(c.allocated_amount for c in prev.budget_categories)
    curr_total = sum(c.allocated_amount for c in curr.budget_categories)
    if abs(prev_total - curr_total) >= 1:
        changes.append(f"Adjusted total category allocations from ₹{prev_total:,.0f} to ₹{curr_total:,.0f}.")

    prev_cats = {c.name for c in prev.budget_categories}
    curr_cats = {c.name for c in curr.budget_categories}
    added_cats = sorted(curr_cats - prev_cats)
    if added_cats:
        changes.append(f"Added budget categories: {', '.join(added_cats)}.")

    prev_tasks = {t.name for t in prev.tasks}
    curr_tasks = {t.name for t in curr.tasks}
    added_tasks = sorted(curr_tasks - prev_tasks)
    if added_tasks:
        changes.append(f"Added tasks: {', '.join(added_tasks)}.")

    prev_deps = sum(len(t.depends_on_indices) for t in prev.tasks)
    curr_deps = sum(len(t.depends_on_indices) for t in curr.tasks)
    if curr_deps != prev_deps:
        changes.append(f"Updated task dependency links ({prev_deps} → {curr_deps}).")

    if not changes:
        changes.append("Refined task deadlines, category allocations, and risk mitigations based on reviewer feedback.")
    return changes


# ─── Groq LLM Agent Prompts ──────────────────────────────────────────────────

def _llm_mastermind(
    *,
    event_type: str,
    event_name: str,
    total_budget: float,
    guest_count: int,
    event_date: str,
    location: str,
    today: date,
    description: Optional[str],
    preferences: Optional[str],
    mandatory_expenses: Optional[List[Dict[str, Any]]],
) -> MastermindStrategy:
    mandatory_str = json.dumps(mandatory_expenses or [])
    system_msg = (
        "You are MASTERMIND (Agent 1: Event Strategist) in Orchestrix AI. "
        "Understand the organizer's requirements, design a cohesive event strategy, and identify "
        "critical requirements the user may have overlooked (permits, power backup, dietary needs, "
        "contingency, accessibility, weather backup). Respond ONLY with valid JSON."
    )
    user_msg = f"""Analyze this event request and produce a strategic blueprint:

Today's Date: {today.isoformat()}
Event Name: {event_name}
Event Type: {event_type}
Event Date: {event_date}
Location: {location}
Guest Count: {guest_count}
Total Budget: ₹{total_budget:,.0f} INR
Description: {description or 'Not provided'}
Preferences: {preferences or 'None specified'}
Mandatory Expenses: {mandatory_str}

Return JSON with this exact schema:
{{
  "theme": "string",
  "description": "2-3 sentence strategic overview",
  "event_pillars": ["3-5 core strategic pillars"],
  "missed_requirements": ["3-6 important overlooked requirements specific to this event/location/guest count"],
  "recommended_categories": ["6-9 budget category names including Contingency Reserve"],
  "key_milestones": ["3-5 major milestones"],
  "strategy_notes": "brief strategic guidance"
}}"""
    data = groq_service.chat_json(
        [{"role": "system", "content": system_msg}, {"role": "user", "content": user_msg}],
        label="agent_1_mastermind",
    )
    return MastermindStrategy(**data)


def _llm_workhorse(
    *,
    strategy: MastermindStrategy,
    event_type: str,
    event_name: str,
    total_budget: float,
    guest_count: int,
    event_date: str,
    location: str,
    today: date,
    preferences: Optional[str],
    mandatory_expenses: Optional[List[Dict[str, Any]]],
    revision_context: Optional[Dict[str, Any]] = None,
) -> ExecutionPlan:
    mandatory_str = json.dumps(mandatory_expenses or [])
    revision_block = ""
    if revision_context:
        revision_block = f"""
REVISION MODE — Address ALL feedback from Devil's Advocate & deterministic checks:
Previous Plan: {json.dumps(revision_context['previous_plan'], separators=(',', ':'))}
Critical Issues to Fix: {json.dumps(revision_context['critical_issues'])}
Reviewer Recommendations: {json.dumps(revision_context['recommendations'])}
Deterministic Violations: {json.dumps(revision_context['deterministic_issues'])}
"""

    system_msg = (
        "You are WORKHORSE (Agent 2: Execution Planner) in Orchestrix AI. "
        "Convert the event strategy into a concrete execution plan with INR budget allocations, "
        "actionable tasks with prerequisite dependency indices, staggered deadlines before the event date, "
        "and unconfirmed vendor resource categories. Never invent real vendor names or confirmed prices. "
        "Respond ONLY with valid JSON."
    )
    user_msg = f"""Build the actionable execution plan:

Today's Date: {today.isoformat()}
Event Name: {event_name} ({event_type})
Event Date: {event_date}
Location: {location}
Guests: {guest_count}
Total Budget: ₹{total_budget:,.0f} INR
Preferences: {preferences or 'None'}
Mandatory Expenses (MUST be preserved as is_mandatory=true, is_fixed=true): {mandatory_str}

Mastermind Strategy:
{strategy.model_dump_json()}
{revision_block}

Return JSON with this exact schema:
{{
  "theme": "string",
  "description": "string",
  "budget_categories": [
    {{
      "name": "string",
      "allocated_amount": <number in INR>,
      "is_mandatory": <boolean>,
      "is_fixed": <boolean>,
      "notes": "illustrative estimate note"
    }}
  ],
  "tasks": [
    {{
      "name": "string",
      "description": "string",
      "priority": "low|medium|high|critical",
      "duration_days": <integer >= 1>,
      "is_milestone": <boolean>,
      "due_date": "YYYY-MM-DD (between {today.isoformat()} and {event_date})",
      "depends_on_indices": [<0-based indices of prerequisite tasks earlier in this array>],
      "notes": "optional string"
    }}
  ],
  "vendor_categories": [
    {{
      "category": "string",
      "notes": "resource requirements (mark as unconfirmed estimate)",
      "estimated_cost": <number or null>
    }}
  ],
  "planning_notes": "string clarifying all costs/vendors are estimates"
}}

Strict Rules:
- Sum of budget_categories[].allocated_amount MUST be <= {total_budget}.
- Include a Contingency / Reserve category (5-10% if feasible).
- Include 6-10 tasks ordered chronologically with valid acyclic depends_on_indices.
- Every user-specified mandatory expense must appear in budget_categories with is_mandatory=true and is_fixed=true.
- Do not fabricate confirmed vendor availability or real quotes."""
    data = groq_service.chat_json(
        [{"role": "system", "content": system_msg}, {"role": "user", "content": user_msg}],
        label="agent_2_workhorse",
    )
    return _sanitize_execution_plan(ExecutionPlan(**data), event_date, today)


def _llm_devils_advocate(
    *,
    plan: ExecutionPlan,
    strategy: MastermindStrategy,
    event_type: str,
    event_name: str,
    total_budget: float,
    guest_count: int,
    event_date: str,
    location: str,
    today: date,
    deterministic_issues: List[str],
    deterministic_risks: List[RiskItem],
    round_num: int,
) -> DevilsAdvocateReview:
    system_msg = (
        "You are DEVIL'S ADVOCATE (Agent 3: Critical Reviewer) in Orchestrix AI. "
        "Independently critique the proposed event plan. DO NOT rubber-stamp or approve plans blindly. "
        "Hunt for budget overruns, underestimated per-guest costs, missing mandatory items, unrealistic "
        "deadlines, missing dependencies, vendor bottlenecks, and guest-count/location risks. "
        "Respond ONLY with valid JSON."
    )
    user_msg = f"""Critically review this event plan (Review Round {round_num}):

Today's Date: {today.isoformat()}
Event: {event_name} ({event_type}) at {location} on {event_date}
Guests: {guest_count} | Budget: ₹{total_budget:,.0f} INR
Missed Requirements Identified by Mastermind: {json.dumps(strategy.missed_requirements)}

Deterministic Audit Findings (Authoritative):
Issues: {json.dumps(deterministic_issues)}
Risks: {json.dumps([r.model_dump() for r in deterministic_risks])}

Proposed Execution Plan:
{plan.model_dump_json()}

Return JSON with this exact schema:
{{
  "verdict": "approved|needs_revision|critical_risks",
  "overall_assessment": "2-3 sentence honest critique",
  "critical_issues": ["specific concrete flaws that Workhorse should fix"],
  "risks": [
    {{
      "severity": "critical|high|medium|low",
      "category": "budget|timeline|vendors|guests|dependencies|operations",
      "title": "short risk title",
      "description": "specific impact",
      "mitigation": "actionable mitigation",
      "source": "devils_advocate"
    }}
  ],
  "recommendations": ["3-5 concrete organizer recommendations"],
  "requires_revision": <boolean — true if fixable budget/task/dependency/contingency flaws remain>
}}"""
    data = groq_service.chat_json(
        [{"role": "system", "content": system_msg}, {"role": "user", "content": user_msg}],
        label=f"agent_3_devils_advocate_r{round_num}",
    )
    review = DevilsAdvocateReview(**data)
    for risk in review.risks:
        if risk.severity not in VALID_SEVERITIES:
            risk.severity = "medium"
        risk.source = "devils_advocate"
    return review


# ─── Deterministic 3-Agent Fallback ──────────────────────────────────────────

def _build_template_execution_plan(
    *,
    event_type: str,
    event_name: str,
    total_budget: float,
    guest_count: int,
    event_date: str,
    today: date,
) -> ExecutionPlan:
    template = FALLBACK_TEMPLATES.get(event_type, FALLBACK_TEMPLATES["other"])
    categories = [
        BudgetCategoryAI(
            name=c["name"],
            allocated_amount=float(round(total_budget * c["pct"])),
            is_mandatory=c.get("mandatory", False),
            is_fixed=c.get("fixed", False),
            notes=f"Illustrative estimate only (~{int(c['pct'] * 100)}% of budget)",
        )
        for c in template["budget_categories"]
    ]
    raw_tasks = template.get("tasks", [])
    deadlines = _stagger_deadlines(len(raw_tasks), event_date, today)
    tasks: List[ExecutionTaskSpec] = []
    for idx, t in enumerate(raw_tasks):
        name, desc, prio, dur, milestone = t
        # Chain logical initial dependencies onto task 0 (primary milestone)
        deps = [0] if idx > 0 and idx <= 2 else ([idx - 1] if idx > 2 else [])
        tasks.append(
            ExecutionTaskSpec(
                name=name,
                description=desc,
                priority=prio,
                duration_days=dur,
                is_milestone=milestone,
                due_date=deadlines[idx],
                depends_on_indices=deps,
            )
        )
    vendors = [
        VendorCategoryAI(
            category=v,
            notes="Estimated resource category — availability & pricing unconfirmed.",
        )
        for v in template.get("vendor_categories", [])
    ]
    return ExecutionPlan(
        theme=template["theme"],
        description=f"{template['description']} Planned for {guest_count} guests ({event_name}).",
        budget_categories=categories,
        tasks=tasks,
        vendor_categories=vendors,
        planning_notes=(
            f"Deterministic template plan (Groq fallback). {template['planning_notes']} "
            "All allocations and vendor categories are illustrative estimates only."
        ),
    )


def _deterministic_strategy(
    *,
    event_type: str,
    event_name: str,
    guest_count: int,
    total_budget: float,
    location: str,
    mandatory_expenses: Optional[List[Dict[str, Any]]],
) -> MastermindStrategy:
    template = FALLBACK_TEMPLATES.get(event_type, FALLBACK_TEMPLATES["other"])
    missed = [
        f"Contingency reserve (5-10%) for unexpected vendor surcharges in {location}.",
        f"Guest-count capacity and seating verification for {guest_count} attendees.",
        "Backup plan for power, AV, and weather disruptions.",
    ]
    if mandatory_expenses:
        missed.append(
            f"Locking {len(mandatory_expenses)} user-specified mandatory cost(s) before variable spend."
        )
    return MastermindStrategy(
        theme=template["theme"],
        description=template["description"],
        event_pillars=[
            "Budget ceiling protection",
            "Milestone-first task sequencing",
            f"Guest experience for {guest_count} attendees",
        ],
        missed_requirements=missed,
        recommended_categories=[c["name"] for c in template["budget_categories"]] + ["Contingency Reserve"],
        key_milestones=[t[0] for t in template.get("tasks", []) if t[4]] or ["Venue Confirmation"],
        strategy_notes=f"Deterministic strategy baseline for ₹{total_budget:,.0f} in {location}.",
    )


def _deterministic_revise_plan(
    *,
    plan: ExecutionPlan,
    total_budget: float,
    mandatory_expenses: Optional[List[Dict[str, Any]]],
    event_date: str,
    today: date,
) -> ExecutionPlan:
    """Deterministically resolve missing mandatory costs, missing contingency, and budget overruns."""
    categories = [c.model_copy() for c in plan.budget_categories]

    # 1. Inject any missing user-specified mandatory expenses
    if mandatory_expenses:
        existing_lower = [c.name.lower() for c in categories]
        for exp in mandatory_expenses:
            exp_name = str(exp.get("name") or "").strip()
            exp_amt = float(exp.get("amount") or 0)
            if not exp_name or exp_amt <= 0:
                continue
            if not any(exp_name.lower() in cn or cn in exp_name.lower() for cn in existing_lower):
                categories.insert(
                    0,
                    BudgetCategoryAI(
                        name=exp_name,
                        allocated_amount=exp_amt,
                        is_mandatory=True,
                        is_fixed=True,
                        notes="User-locked mandatory expense",
                    ),
                )
                existing_lower.append(exp_name.lower())

    # 2. Ensure a contingency/reserve category exists if budget allows
    has_contingency = any(
        any(k in c.name.lower() for k in ("contingency", "buffer", "miscellaneous", "reserve"))
        for c in categories
    )
    if not has_contingency and total_budget > 0:
        categories.append(
            BudgetCategoryAI(
                name="Contingency Reserve",
                allocated_amount=round(total_budget * 0.05),
                is_mandatory=False,
                is_fixed=False,
                notes="5% emergency reserve (estimate)",
            )
        )

    # 3. Scale variable categories proportionally so total stays <= total_budget when feasible
    locked_sum = sum(c.allocated_amount for c in categories if c.is_mandatory or c.is_fixed)
    variable_cats = [c for c in categories if not c.is_mandatory and not c.is_fixed]
    variable_sum = sum(c.allocated_amount for c in variable_cats)
    remaining = total_budget - locked_sum
    if remaining >= 0 and variable_sum > remaining and variable_sum > 0:
        scale = remaining / variable_sum
        for cat in variable_cats:
            cat.allocated_amount = float(round(cat.allocated_amount * scale))
        overshoot = sum(c.allocated_amount for c in categories) - total_budget
        if overshoot > 0 and variable_cats:
            largest_var = max(variable_cats, key=lambda c: c.allocated_amount)
            if largest_var.allocated_amount >= overshoot:
                largest_var.allocated_amount = float(round(largest_var.allocated_amount - overshoot))

    # 4. Ensure tasks have dependencies if missing
    tasks = [t.model_copy() for t in plan.tasks]
    if len(tasks) >= 3 and all(len(t.depends_on_indices) == 0 for t in tasks):
        for idx in range(1, len(tasks)):
            tasks[idx].depends_on_indices = [0 if idx <= 2 else idx - 1]

    revised = ExecutionPlan(
        theme=plan.theme,
        description=plan.description,
        budget_categories=categories,
        tasks=tasks,
        vendor_categories=plan.vendor_categories,
        planning_notes=plan.planning_notes,
    )
    return _sanitize_execution_plan(revised, event_date, today)


def _run_deterministic_three_agent_fallback(
    *,
    event_type: str,
    event_name: str,
    total_budget: float,
    guest_count: int,
    event_date: str,
    location: str,
    mandatory_expenses: Optional[List[Dict[str, Any]]],
    today: date,
    failure_reason: Optional[str] = None,
) -> MultiAgentPlanResult:
    trace: List[AgentTraceStep] = []

    strategy = _deterministic_strategy(
        event_type=event_type,
        event_name=event_name,
        guest_count=guest_count,
        total_budget=total_budget,
        location=location,
        mandatory_expenses=mandatory_expenses,
    )
    trace.append(
        AgentTraceStep(
            agent="Mastermind",
            role="Event Strategist",
            round=1,
            status="fallback",
            summary=f"Created strategic blueprint '{strategy.theme}' (deterministic fallback).",
            findings=strategy.event_pillars + strategy.missed_requirements[:2],
        )
    )

    plan = _build_template_execution_plan(
        event_type=event_type,
        event_name=event_name,
        total_budget=total_budget,
        guest_count=guest_count,
        event_date=event_date,
        today=today,
    )
    trace.append(
        AgentTraceStep(
            agent="Workhorse",
            role="Execution Planner",
            round=1,
            status="fallback",
            summary=f"Generated {len(plan.budget_categories)} budget categories, {len(plan.tasks)} tasks, and {len(plan.vendor_categories)} vendor placeholders.",
            findings=[
                f"Total initial allocation: ₹{sum(c.allocated_amount for c in plan.budget_categories):,.0f}",
                f"Task dependency links configured: {sum(len(t.depends_on_indices) for t in plan.tasks)}",
            ],
        )
    )

    revision_rounds = 0
    _, issues_r1, risks_r1 = _audit_plan_deterministically(
        plan,
        total_budget=total_budget,
        guest_count=guest_count,
        event_type=event_type,
        event_date_str=event_date,
        mandatory_expenses=mandatory_expenses,
        today=today,
    )

    if issues_r1:
        trace.append(
            AgentTraceStep(
                agent="Devil's Advocate",
                role="Critical Reviewer",
                round=1,
                status="flagged",
                summary=f"Flagged {len(issues_r1)} critical issue(s) and {len(risks_r1)} risk(s) requiring revision.",
                findings=[r.title for r in risks_r1],
                feedback=issues_r1,
            )
        )
        revised_plan = _deterministic_revise_plan(
            plan=plan,
            total_budget=total_budget,
            mandatory_expenses=mandatory_expenses,
            event_date=event_date,
            today=today,
        )
        changes = _summarize_plan_diff(plan, revised_plan)
        plan = revised_plan
        revision_rounds = 1
        trace.append(
            AgentTraceStep(
                agent="Workhorse",
                role="Execution Planner",
                round=2,
                status="revised",
                summary="Revised budget allocations and constraints using Devil's Advocate feedback.",
                changes_made=changes,
            )
        )

    validation_dict, final_issues, final_risks = _audit_plan_deterministically(
        plan,
        total_budget=total_budget,
        guest_count=guest_count,
        event_type=event_type,
        event_date_str=event_date,
        mandatory_expenses=mandatory_expenses,
        today=today,
    )

    verdict = "approved" if validation_dict["is_feasible"] and not final_issues else (
        "critical_risks" if not validation_dict["is_feasible"] else "needs_revision"
    )
    recommendations = [
        "Verify vendor availability and obtain written quotes before marking vendors as booked.",
        f"Confirm venue capacity accommodates {guest_count} guests comfortably.",
        "Keep 5–10% contingency reserve untouched until final event week.",
    ]
    if failure_reason:
        recommendations.insert(0, f"Live Groq AI unavailable ({failure_reason}); deterministic fallback applied.")

    final_review = DevilsAdvocateReview(
        verdict=verdict,
        overall_assessment=(
            "Deterministic audit completed. All budget and schedule constraints pass."
            if validation_dict["is_feasible"]
            else f"Deterministic audit found unresolved constraint violations: {validation_dict['summary']}"
        ),
        critical_issues=final_issues,
        risks=final_risks,
        recommendations=recommendations,
        requires_revision=not validation_dict["is_feasible"],
    )
    trace.append(
        AgentTraceStep(
            agent="Devil's Advocate",
            role="Critical Reviewer",
            round=revision_rounds + 1,
            status="completed" if verdict == "approved" else "flagged",
            summary=final_review.overall_assessment,
            findings=[r.title for r in final_risks],
            feedback=final_issues or ["No blocking constraint violations remain."],
        )
    )

    return MultiAgentPlanResult(
        execution_plan=plan,
        strategy=strategy,
        final_review=final_review,
        agent_trace=trace,
        revision_rounds=revision_rounds,
        is_ai_generated=False,
        unresolved_risks=final_risks,
        recommendations=recommendations,
    )


# ─── Public Three-Agent Entry Point ──────────────────────────────────────────

def run_three_agent_planning(
    *,
    event_type: str,
    event_name: str,
    total_budget: float,
    guest_count: int,
    event_date: str,
    location: str,
    description: Optional[str] = None,
    preferences: Optional[str] = None,
    mandatory_expenses: Optional[List[Dict[str, Any]]] = None,
    today: Optional[date] = None,
) -> MultiAgentPlanResult:
    """
    Execute the Mastermind -> Workhorse -> Devil's Advocate (up to 2 revisions) workflow.
    Always verifies final output with deterministic PlanForge checks and falls back
    gracefully if Groq is unavailable or raises an exception.
    """
    ref_today = today or date.today()

    if not groq_service.is_available:
        return _run_deterministic_three_agent_fallback(
            event_type=event_type,
            event_name=event_name,
            total_budget=total_budget,
            guest_count=guest_count,
            event_date=event_date,
            location=location,
            mandatory_expenses=mandatory_expenses,
            today=ref_today,
        )

    try:
        trace: List[AgentTraceStep] = []

        # 1. Mastermind creates initial strategy
        strategy = _llm_mastermind(
            event_type=event_type,
            event_name=event_name,
            total_budget=total_budget,
            guest_count=guest_count,
            event_date=event_date,
            location=location,
            today=ref_today,
            description=description,
            preferences=preferences,
            mandatory_expenses=mandatory_expenses,
        )
        trace.append(
            AgentTraceStep(
                agent="Mastermind",
                role="Event Strategist",
                round=1,
                status="completed",
                summary=f"Designed strategy '{strategy.theme}' with {len(strategy.event_pillars)} pillars and {len(strategy.missed_requirements)} overlooked requirements.",
                findings=strategy.event_pillars + strategy.missed_requirements,
            )
        )

        # 2. Workhorse builds initial actionable plan
        plan = _llm_workhorse(
            strategy=strategy,
            event_type=event_type,
            event_name=event_name,
            total_budget=total_budget,
            guest_count=guest_count,
            event_date=event_date,
            location=location,
            today=ref_today,
            preferences=preferences,
            mandatory_expenses=mandatory_expenses,
        )
        trace.append(
            AgentTraceStep(
                agent="Workhorse",
                role="Execution Planner",
                round=1,
                status="completed",
                summary=f"Structured {len(plan.budget_categories)} budget categories, {len(plan.tasks)} tasks, and {len(plan.vendor_categories)} vendor resource types.",
                findings=[
                    f"Planned allocation: ₹{sum(c.allocated_amount for c in plan.budget_categories):,.0f} / ₹{total_budget:,.0f}",
                    f"Dependency links created: {sum(len(t.depends_on_indices) for t in plan.tasks)}",
                ],
            )
        )

        # 3-5. Devil's Advocate review <-> Workhorse revision (max 2 revision attempts)
        revision_rounds = 0
        final_review: Optional[DevilsAdvocateReview] = None

        for attempt in range(1, MAX_REVISION_ATTEMPTS + 2):
            validation_dict, det_issues, det_risks = _audit_plan_deterministically(
                plan,
                total_budget=total_budget,
                guest_count=guest_count,
                event_type=event_type,
                event_date_str=event_date,
                mandatory_expenses=mandatory_expenses,
                today=ref_today,
            )

            try:
                review = _llm_devils_advocate(
                    plan=plan,
                    strategy=strategy,
                    event_type=event_type,
                    event_name=event_name,
                    total_budget=total_budget,
                    guest_count=guest_count,
                    event_date=event_date,
                    location=location,
                    today=ref_today,
                    deterministic_issues=det_issues,
                    deterministic_risks=det_risks,
                    round_num=attempt,
                )
            except Exception as review_exc:
                logger.warning("Devil's Advocate LLM round %d failed (%s); synthesizing deterministic audit.", attempt, review_exc)
                review = DevilsAdvocateReview(
                    verdict="approved" if validation_dict["is_feasible"] and not det_issues else ("critical_risks" if not validation_dict["is_feasible"] else "needs_revision"),
                    overall_assessment="Deterministic audit completed after LLM reviewer fallback.",
                    critical_issues=det_issues,
                    risks=[],
                    recommendations=[r.mitigation for r in det_risks[:4]] or ["Verify vendor availability and written quotes."],
                    requires_revision=bool(det_issues),
                )

            # Never let LLM approve a plan that fails deterministic PlanForge checks
            if det_issues and not review.requires_revision:
                review.requires_revision = True
                review.critical_issues = list(dict.fromkeys(det_issues + review.critical_issues))
                if review.verdict == "approved":
                    review.verdict = "critical_risks" if not validation_dict["is_feasible"] else "needs_revision"

            # Merge deterministic risks with reviewer risks
            combined_risks = list(det_risks) + list(review.risks)
            review.risks = combined_risks
            final_review = review

            should_revise = review.requires_revision and revision_rounds < MAX_REVISION_ATTEMPTS
            trace.append(
                AgentTraceStep(
                    agent="Devil's Advocate",
                    role="Critical Reviewer",
                    round=attempt,
                    status="flagged" if (review.requires_revision or not validation_dict["is_feasible"]) else "completed",
                    summary=review.overall_assessment,
                    findings=[r.title for r in combined_risks[:6]],
                    feedback=review.critical_issues or review.recommendations[:3],
                )
            )

            if not should_revise:
                break

            # Workhorse revises using Devil's Advocate feedback
            try:
                revised_plan = _llm_workhorse(
                    strategy=strategy,
                    event_type=event_type,
                    event_name=event_name,
                    total_budget=total_budget,
                    guest_count=guest_count,
                    event_date=event_date,
                    location=location,
                    today=ref_today,
                    preferences=preferences,
                    mandatory_expenses=mandatory_expenses,
                    revision_context={
                        "previous_plan": plan.model_dump(),
                        "critical_issues": review.critical_issues,
                        "recommendations": review.recommendations,
                        "deterministic_issues": det_issues,
                    },
                )
            except Exception as rev_exc:
                logger.warning("Workhorse LLM revision round %d failed (%s); applying deterministic revision.", attempt, rev_exc)
                revised_plan = _deterministic_revise_plan(
                    plan=plan,
                    total_budget=total_budget,
                    mandatory_expenses=mandatory_expenses,
                    event_date=event_date,
                    today=ref_today,
                )
            changes = _summarize_plan_diff(plan, revised_plan)
            plan = revised_plan
            revision_rounds += 1
            trace.append(
                AgentTraceStep(
                    agent="Workhorse",
                    role="Execution Planner",
                    round=attempt + 1,
                    status="revised",
                    summary=f"Completed revision #{revision_rounds} addressing Devil's Advocate feedback.",
                    changes_made=changes,
                )
            )

        assert final_review is not None
        return MultiAgentPlanResult(
            execution_plan=plan,
            strategy=strategy,
            final_review=final_review,
            agent_trace=trace,
            revision_rounds=revision_rounds,
            is_ai_generated=True,
            unresolved_risks=final_review.risks,
            recommendations=final_review.recommendations,
        )
    except Exception as exc:
        logger.warning("Three-agent Groq orchestration failed (%s); falling back to deterministic workflow.", exc)
        return _run_deterministic_three_agent_fallback(
            event_type=event_type,
            event_name=event_name,
            total_budget=total_budget,
            guest_count=guest_count,
            event_date=event_date,
            location=location,
            mandatory_expenses=mandatory_expenses,
            today=ref_today,
            failure_reason=type(exc).__name__,
        )


# ─── Three-Agent Replan Workflow ─────────────────────────────────────────────

class ReplanWorkhorseAdjustments(BaseModel):
    category_amounts: Dict[str, float] = Field(default_factory=dict)
    rationale: str = ""


class ReplanWorkflowResult(BaseModel):
    revised_categories: List[Dict[str, Any]]
    validation_dict: Dict[str, Any]
    is_feasible: bool
    financial_feasibility: Dict[str, Any]
    explanation: str
    strategy: MastermindStrategy
    final_review: DevilsAdvocateReview
    agent_trace: List[AgentTraceStep]
    revision_rounds: int = 0
    unresolved_risks: List[RiskItem] = Field(default_factory=list)
    recommendations: List[str] = Field(default_factory=list)
    is_ai_generated: bool = False


def _audit_replan_deterministically(
    *,
    revised_categories: List[Dict[str, Any]],
    cat_meta_by_id: Dict[str, Dict[str, Any]],
    schedule_tasks: List[ScheduleTask],
    revised_budget: float,
    revised_date: str,
    revised_guests: int,
    original_budget: float,
    original_date: str,
    original_guests: int,
    actual_expenses: float,
    vendor_commitments: float,
    today: date,
) -> Tuple[Any, Dict[str, Any], bool, Dict[str, Any], List[str], List[RiskItem]]:
    budget_items = [
        BudgetItem(
            id=cat["id"],
            name=cat["name"],
            amount=cat["revised_amount"],
            is_mandatory=cat["is_mandatory"],
            is_fixed=cat["is_fixed"],
            min_amount=float(cat_meta_by_id.get(cat["id"], {}).get("min_amount") or 0.0),
            max_amount=cat_meta_by_id.get(cat["id"], {}).get("max_amount"),
        )
        for cat in revised_categories
    ]
    event_date_obj = _parse_iso_date(revised_date, today)
    validator = PlanForgeValidator()
    validation = validator.validate_plan(
        total_budget=revised_budget,
        budget_items=budget_items,
        tasks=schedule_tasks,
        event_date=event_date_obj,
    )
    validation_dict = validator.to_dict(validation)

    financial_minimum = actual_expenses + vendor_commitments
    financial_shortfall = max(0.0, financial_minimum - revised_budget)
    financial_is_feasible = financial_shortfall == 0
    financial_feasibility = {
        "is_feasible": financial_is_feasible,
        "proposed_budget": revised_budget,
        "actual_expenses": actual_expenses,
        "vendor_commitments": vendor_commitments,
        "minimum_budget": financial_minimum,
        "shortfall": financial_shortfall,
    }
    if not financial_is_feasible:
        validation_dict["violations"].append(
            f"Existing actual expenses and booked/confirmed vendor commitments total "
            f"₹{financial_minimum:,.0f}, exceeding the proposed budget by "
            f"₹{financial_shortfall:,.0f}."
        )
    validation_dict["financial_feasibility"] = financial_feasibility

    is_feasible = bool(validation.is_feasible and financial_is_feasible)
    validation_dict["is_feasible"] = is_feasible
    if not is_feasible:
        validation_dict["overall_status"] = "infeasible"

    issues: List[str] = list(validation_dict.get("violations", []))
    risks: List[RiskItem] = []

    if not financial_is_feasible:
        risks.append(
            RiskItem(
                severity="critical",
                category="budget",
                title="Proposed budget below committed spend",
                description=(
                    f"Existing paid expenses (₹{actual_expenses:,.0f}) and booked/confirmed vendor "
                    f"commitments (₹{vendor_commitments:,.0f}) require at least ₹{financial_minimum:,.0f}."
                ),
                mitigation=f"Raise budget to at least ₹{financial_minimum:,.0f} or renegotiate booked commitments.",
                source="planforge",
            )
        )

    total_proposed = sum(float(c["revised_amount"]) for c in revised_categories)
    if total_proposed > revised_budget + 0.01:
        excess = round(total_proposed - revised_budget, 2)
        issues.append(
            f"Category allocations (₹{total_proposed:,.0f}) exceed revised budget (₹{revised_budget:,.0f}) by ₹{excess:,.0f}."
        )
        risks.append(
            RiskItem(
                severity="high" if validation.budget_result.is_feasible else "critical",
                category="budget",
                title="Variable categories exceed revised budget",
                description=f"Category allocations still total ₹{total_proposed:,.0f} against a ₹{revised_budget:,.0f} cap.",
                mitigation="Trim flexible non-mandatory categories to absorb the budget reduction.",
                source="planforge",
            )
        )

    if not validation.budget_result.is_feasible:
        risks.append(
            RiskItem(
                severity="critical",
                category="budget",
                title="Mandatory/fixed allocations exceed budget ceiling",
                description="Locked mandatory or fixed budget categories exceed the revised event budget.",
                mitigation="Increase total budget or release locked category constraints before accepting.",
                source="planforge",
            )
        )

    if not validation.scheduling_result.is_feasible:
        risks.append(
            RiskItem(
                severity="critical",
                category="schedule",
                title="Task dependencies miss revised deadlines",
                description="One or more prerequisite chains or due dates cannot complete within the revised timeline.",
                mitigation="Extend task due dates, push out event date, or parallelize independent work.",
                source="planforge",
            )
        )

    if revised_guests > original_guests and revised_budget <= original_budget:
        risks.append(
            RiskItem(
                severity="high",
                category="guests",
                title="Guest count increased without extra budget",
                description=(
                    f"Guests increased from {original_guests} to {revised_guests} while budget stayed at "
                    f"₹{revised_budget:,.0f}."
                ),
                mitigation="Verify per-guest catering & seating rates or increase catering/contingency buffer.",
                source="devils_advocate",
            )
        )

    orig_dt = _parse_iso_date(original_date, today)
    rev_dt = _parse_iso_date(revised_date, today)
    if rev_dt < orig_dt:
        risks.append(
            RiskItem(
                severity="medium",
                category="schedule",
                title="Earlier event date compresses vendor lead time",
                description=f"Moving event date from {original_date} to {revised_date} shortens prep lead time.",
                mitigation="Confirm rush turnaround capacity with booked vendors immediately.",
                source="devils_advocate",
            )
        )

    return validation, validation_dict, is_feasible, financial_feasibility, issues, risks


def _apply_replan_workhorse_adjustments(
    *,
    base_categories: List[Dict[str, Any]],
    revised_budget: float,
    original_budget: float,
    scale_up: bool = False,
    optimized_allocations: Optional[Dict[str, float]] = None,
    llm_amounts: Optional[Dict[str, float]] = None,
) -> Tuple[List[Dict[str, Any]], List[str]]:
    """Build revised categories while strictly preserving locked mandatory/fixed categories."""
    budget_scale = (revised_budget / original_budget) if original_budget > 0 else 1.0
    updated: List[Dict[str, Any]] = []
    changes_made: List[str] = []

    for cat in base_categories:
        orig_amt = float(cat["original_amount"])
        prev_amt = float(cat["revised_amount"])
        is_locked = bool(cat["is_fixed"] or cat["is_mandatory"])
        new_amt = prev_amt

        if is_locked:
            new_amt = orig_amt
        elif optimized_allocations is not None and cat["id"] in optimized_allocations:
            new_amt = round(float(optimized_allocations[cat["id"]]), 2)
        elif llm_amounts and cat["name"] in llm_amounts:
            candidate = float(llm_amounts[cat["name"]])
            new_amt = round(max(0.0, candidate), 2)
        elif scale_up and revised_budget > original_budget:
            new_amt = round(orig_amt * budget_scale, 2)

        if abs(new_amt - prev_amt) > 0.01:
            changes_made.append(
                f"{cat['name']}: ₹{prev_amt:,.0f} → ₹{new_amt:,.0f}"
            )
        updated.append({**cat, "revised_amount": new_amt})

    return updated, changes_made


def _llm_replan_mastermind(
    *,
    event_name: str,
    event_type: str,
    location: str,
    change_description: str,
    original_budget: float,
    revised_budget: float,
    original_date: str,
    revised_date: str,
    original_guests: int,
    revised_guests: int,
    categories: List[Dict[str, Any]],
    actual_expenses: float,
    vendor_commitments: float,
) -> MastermindStrategy:
    prompt = f"""You are MASTERMIND (Event Strategist) inside Orchestrix AI evaluating a proposed REPLAN.
Return ONLY valid JSON matching the MastermindStrategy schema.

EVENT: {event_name} ({event_type}) in {location}
REPLAN REQUEST: "{change_description}"
DELTAS:
- Budget: ₹{original_budget:,.0f} -> ₹{revised_budget:,.0f}
- Date: {original_date} -> {revised_date}
- Guests: {original_guests} -> {revised_guests}
COMMITTED SPEND FLOOR: Paid ₹{actual_expenses:,.0f} + Booked Vendors ₹{vendor_commitments:,.0f}
CATEGORIES: {json.dumps([{k: c[k] for k in ("name", "original_amount", "is_mandatory", "is_fixed")} for c in categories])}

JSON SCHEMA:
{{
  "theme": "Short replan strategy title",
  "description": "1-2 sentence strategic impact assessment",
  "event_pillars": ["3 key priorities to protect during this change"],
  "missed_requirements": ["2-4 indirect impacts or blind spots caused by this change"],
  "recommended_categories": ["category names needing adjustment or protection"],
  "key_milestones": ["critical checkpoints impacted"],
  "strategy_notes": "Concise guidance for Workhorse"
}}"""
    raw = groq_service.chat_json(
        [
            {"role": "system", "content": "You are Mastermind, an expert event replanning strategist. Output valid JSON only."},
            {"role": "user", "content": prompt},
        ],
        label="replan_mastermind",
    )
    return MastermindStrategy.model_validate(raw)


def _llm_replan_workhorse(
    *,
    strategy: MastermindStrategy,
    event_name: str,
    revised_budget: float,
    revised_date: str,
    revised_guests: int,
    categories: List[Dict[str, Any]],
    revision_feedback: Optional[List[str]] = None,
) -> ReplanWorkhorseAdjustments:
    feedback_block = ""
    if revision_feedback:
        feedback_block = f"\nDEVIL'S ADVOCATE FEEDBACK TO RESOLVE:\n{json.dumps(revision_feedback)}\n"

    prompt = f"""You are WORKHORSE (Execution Planner) adjusting flexible budget categories for a replan.
Return ONLY valid JSON matching the schema below.

EVENT: {event_name} | TARGET BUDGET: ₹{revised_budget:,.0f} | DATE: {revised_date} | GUESTS: {revised_guests}
MASTERMIND GUIDANCE: {strategy.strategy_notes}
{feedback_block}
CURRENT CATEGORIES:
{json.dumps([{k: c[k] for k in ("name", "original_amount", "revised_amount", "is_mandatory", "is_fixed")} for c in categories])}

STRICT RULES:
1. NEVER change any category where is_mandatory=true or is_fixed=true — keep its original_amount exact.
2. Adjust only flexible categories (is_mandatory=false and is_fixed=false) so total spend stays <= ₹{revised_budget:,.0f} if possible.
3. Map category name -> numeric INR amount in "category_amounts".

JSON SCHEMA:
{{
  "category_amounts": {{"Category Name": 12345}},
  "rationale": "Short explanation of adjustments made"
}}"""
    raw = groq_service.chat_json(
        [
            {"role": "system", "content": "You are Workhorse, an execution planner. Output valid JSON only."},
            {"role": "user", "content": prompt},
        ],
        label="replan_workhorse",
    )
    return ReplanWorkhorseAdjustments.model_validate(raw)


def _llm_replan_devils_advocate(
    *,
    event_name: str,
    change_description: str,
    revised_budget: float,
    revised_date: str,
    revised_guests: int,
    revised_categories: List[Dict[str, Any]],
    deterministic_issues: List[str],
    deterministic_risks: List[RiskItem],
    round_num: int,
) -> DevilsAdvocateReview:
    prompt = f"""You are DEVIL'S ADVOCATE (Critical Reviewer) performing round {round_num} audit of a proposed event replan.
Do NOT rubber-stamp. Output ONLY valid JSON matching DevilsAdvocateReview.

EVENT: {event_name}
REQUESTED CHANGE: "{change_description}"
PROPOSED STATE: Budget ₹{revised_budget:,.0f}, Date {revised_date}, Guests {revised_guests}
CATEGORIES: {json.dumps([{k: c[k] for k in ("name", "original_amount", "revised_amount", "is_mandatory", "is_fixed")} for c in revised_categories])}
DETERMINISTIC ENGINE ISSUES: {json.dumps(deterministic_issues)}
DETERMINISTIC RISKS: {json.dumps([r.model_dump() for r in deterministic_risks])}

RULES:
- If DETERMINISTIC ENGINE ISSUES is non-empty, requires_revision MUST be true (unless no variable cuts can solve locked/committed violations) and verdict cannot be "approved".
- Identify any hidden vendor, catering per-guest, timeline compression, or overrun risks.

JSON SCHEMA:
{{
  "verdict": "approved|needs_revision|critical_risks",
  "overall_assessment": "1-2 sentence audit verdict",
  "critical_issues": ["specific issues"],
  "risks": [
    {{"severity": "high|medium|low|critical", "category": "budget|schedule|guests|vendors|operations", "title": "Short title", "description": "Details", "mitigation": "Action", "source": "devils_advocate"}}
  ],
  "recommendations": ["practical action items"],
  "requires_revision": true
}}"""
    raw = groq_service.chat_json(
        [
            {"role": "system", "content": "You are Devil's Advocate, an uncompromising event plan auditor. Output valid JSON only."},
            {"role": "user", "content": prompt},
        ],
        label="replan_devils_advocate",
    )
    review = DevilsAdvocateReview.model_validate(raw)
    if review.verdict not in {"approved", "needs_revision", "critical_risks"}:
        review.verdict = "needs_revision"
    for r in review.risks:
        if r.severity.lower() not in VALID_SEVERITIES:
            r.severity = "medium"
        else:
            r.severity = r.severity.lower()
    return review


def _build_replan_explanation(
    *,
    is_feasible: bool,
    financial_is_feasible: bool,
    validation_dict: Dict[str, Any],
    parsed_summary: str,
    event_name: str,
    actual_expenses: float,
    vendor_commitments: float,
    revised_budget: float,
) -> str:
    if not financial_is_feasible:
        financial_minimum = actual_expenses + vendor_commitments
        financial_shortfall = max(0.0, financial_minimum - revised_budget)
        return (
            f"Existing actual expenses and booked/confirmed vendor commitments total "
            f"₹{financial_minimum:,.0f}, exceeding the proposed budget by "
            f"₹{financial_shortfall:,.0f}."
        )
    if not validation_dict.get("budget", {}).get("is_feasible", True) or not validation_dict.get("scheduling", {}).get("is_feasible", True):
        return groq_service.explain_constraint_violation(
            violation_details=validation_dict,
            event_name=event_name,
        )
    return parsed_summary or "Changes applied successfully."


def _run_deterministic_three_agent_replan_fallback(
    *,
    event_name: str,
    event_type: str,
    location: str,
    change_description: str,
    original_budget: float,
    revised_budget: float,
    original_date: str,
    revised_date: str,
    original_guests: int,
    revised_guests: int,
    base_categories: List[Dict[str, Any]],
    cat_meta_by_id: Dict[str, Dict[str, Any]],
    schedule_tasks: List[ScheduleTask],
    actual_expenses: float,
    vendor_commitments: float,
    parsed_summary: str,
    today: date,
    failure_reason: Optional[str] = None,
) -> ReplanWorkflowResult:
    locked_total = sum(
        float(c["original_amount"]) for c in base_categories if c["is_mandatory"] or c["is_fixed"]
    )
    delta_budget = revised_budget - original_budget
    missed = [
        f"Protecting ₹{locked_total:,.0f} in mandatory/fixed categories and ₹{actual_expenses + vendor_commitments:,.0f} in committed spend.",
    ]
    if revised_guests > original_guests:
        missed.append(f"Scaling catering & venue capacity for +{revised_guests - original_guests} additional guest(s).")
    if delta_budget < 0:
        missed.append("Absorbing budget reduction cleanly across flexible variable categories only.")

    strategy = MastermindStrategy(
        theme=f"Replan Strategy: {event_name}",
        description=(
            f"Assessing impact of budget ₹{original_budget:,.0f} → ₹{revised_budget:,.0f}, "
            f"date {original_date} → {revised_date}, guests {original_guests} → {revised_guests}."
        ),
        event_pillars=[
            "Preserve mandatory and fixed commitments",
            "Maintain PlanForge schedule feasibility",
            "Respect committed spend floor",
        ],
        missed_requirements=missed,
        recommended_categories=[c["name"] for c in base_categories if not (c["is_mandatory"] or c["is_fixed"])],
        key_milestones=[t.name for t in schedule_tasks if t.is_milestone][:3] or ["Vendor Reconfirmation"],
        strategy_notes=(
            "Deterministic fallback replan strategy"
            + (f" ({failure_reason})" if failure_reason else "")
        ),
    )

    trace: List[AgentTraceStep] = [
        AgentTraceStep(
            agent="Mastermind",
            role="Event Strategist",
            round=1,
            status="fallback",
            summary=f"Analyzed replan impact on {len(base_categories)} categories and {len(schedule_tasks)} scheduled tasks.",
            findings=missed,
        )
    ]

    # Workhorse Round 1: scale up variable items on budget increase, keep baseline on cut so Devil's Advocate audits overrun
    revised_categories, r1_changes = _apply_replan_workhorse_adjustments(
        base_categories=base_categories,
        revised_budget=revised_budget,
        original_budget=original_budget,
        scale_up=(revised_budget > original_budget),
    )
    trace.append(
        AgentTraceStep(
            agent="Workhorse",
            role="Execution Planner",
            round=1,
            status="fallback",
            summary=f"Prepared candidate allocation across {len(revised_categories)} budget categories.",
            findings=[
                f"Candidate spend: ₹{sum(c['revised_amount'] for c in revised_categories):,.0f} vs target ₹{revised_budget:,.0f}"
            ],
            changes_made=r1_changes,
        )
    )

    revision_rounds = 0
    final_review: Optional[DevilsAdvocateReview] = None
    validation = None
    validation_dict: Dict[str, Any] = {}
    is_feasible = False
    financial_feasibility: Dict[str, Any] = {}

    for attempt in range(1, MAX_REVISION_ATTEMPTS + 2):
        validation, validation_dict, is_feasible, financial_feasibility, det_issues, det_risks = (
            _audit_replan_deterministically(
                revised_categories=revised_categories,
                cat_meta_by_id=cat_meta_by_id,
                schedule_tasks=schedule_tasks,
                revised_budget=revised_budget,
                revised_date=revised_date,
                revised_guests=revised_guests,
                original_budget=original_budget,
                original_date=original_date,
                original_guests=original_guests,
                actual_expenses=actual_expenses,
                vendor_commitments=vendor_commitments,
                today=today,
            )
        )

        # Check if flexible LP reallocation can solve a variable budget overrun
        total_proposed = sum(float(c["revised_amount"]) for c in revised_categories)
        has_flexible_cuts = (
            revised_budget < original_budget
            and validation.budget_result.is_feasible
            and total_proposed > revised_budget + 0.01
            and any(not (c["is_fixed"] or c["is_mandatory"]) for c in revised_categories)
        )
        needs_revision = bool(has_flexible_cuts)
        verdict = "critical_risks" if not is_feasible else ("needs_revision" if needs_revision else "approved")
        recommendations = [r.mitigation for r in det_risks[:4]] or [
            "Reconfirm revised guest count and schedule dates with all active vendors."
        ]

        final_review = DevilsAdvocateReview(
            verdict=verdict,
            overall_assessment=(
                "Replan passes PlanForge budget, financial exposure, and schedule checks."
                if is_feasible and not needs_revision
                else "; ".join(det_issues[:2]) or "Flexible variable categories require trimming to match the new budget."
            ),
            critical_issues=det_issues,
            risks=det_risks,
            recommendations=recommendations,
            requires_revision=needs_revision,
        )

        trace.append(
            AgentTraceStep(
                agent="Devil's Advocate",
                role="Critical Reviewer",
                round=attempt,
                status="flagged" if (needs_revision or not is_feasible) else "completed",
                summary=final_review.overall_assessment,
                findings=[r.title for r in det_risks[:5]],
                feedback=det_issues or recommendations[:3],
            )
        )

        if not needs_revision or revision_rounds >= MAX_REVISION_ATTEMPTS:
            break

        revised_categories, rev_changes = _apply_replan_workhorse_adjustments(
            base_categories=base_categories,
            revised_budget=revised_budget,
            original_budget=original_budget,
            optimized_allocations=validation.budget_result.optimized_allocations,
        )
        revision_rounds += 1
        trace.append(
            AgentTraceStep(
                agent="Workhorse",
                role="Execution Planner",
                round=attempt + 1,
                status="revised",
                summary=f"Revision #{revision_rounds}: applied PlanForge reallocation on variable categories while protecting mandatory items.",
                changes_made=rev_changes or ["Preserved mandatory & fixed category ceilings."],
            )
        )

    assert final_review is not None
    explanation = _build_replan_explanation(
        is_feasible=is_feasible,
        financial_is_feasible=financial_feasibility.get("is_feasible", True),
        validation_dict=validation_dict,
        parsed_summary=parsed_summary,
        event_name=event_name,
        actual_expenses=actual_expenses,
        vendor_commitments=vendor_commitments,
        revised_budget=revised_budget,
    )

    return ReplanWorkflowResult(
        revised_categories=revised_categories,
        validation_dict=validation_dict,
        is_feasible=is_feasible,
        financial_feasibility=financial_feasibility,
        explanation=explanation,
        strategy=strategy,
        final_review=final_review,
        agent_trace=trace,
        revision_rounds=revision_rounds,
        unresolved_risks=final_review.risks,
        recommendations=final_review.recommendations,
        is_ai_generated=False,
    )


def run_three_agent_replan(
    *,
    event_name: str,
    event_type: str,
    location: str,
    change_description: str,
    original_budget: float,
    revised_budget: float,
    original_date: str,
    revised_date: str,
    original_guests: int,
    revised_guests: int,
    categories: List[Dict[str, Any]],
    schedule_tasks: List[ScheduleTask],
    actual_expenses: float,
    vendor_commitments: float,
    parsed_summary: str,
    today: Optional[date] = None,
) -> ReplanWorkflowResult:
    """
    Execute Mastermind -> Workhorse -> Devil's Advocate (up to 2 revisions) for replanning.
    PlanForgeValidator and financial exposure checks always remain authoritative.
    """
    ref_today = today or date.today()
    cat_meta_by_id = {c["id"]: c for c in categories}
    base_categories = [
        {
            "id": c["id"],
            "name": c["name"],
            "original_amount": float(c["allocated_amount"]),
            "revised_amount": float(c["allocated_amount"]),
            "is_mandatory": bool(c["is_mandatory"]),
            "is_fixed": bool(c["is_fixed"]),
        }
        for c in categories
    ]

    if not groq_service.is_available:
        return _run_deterministic_three_agent_replan_fallback(
            event_name=event_name,
            event_type=event_type,
            location=location,
            change_description=change_description,
            original_budget=original_budget,
            revised_budget=revised_budget,
            original_date=original_date,
            revised_date=revised_date,
            original_guests=original_guests,
            revised_guests=revised_guests,
            base_categories=base_categories,
            cat_meta_by_id=cat_meta_by_id,
            schedule_tasks=schedule_tasks,
            actual_expenses=actual_expenses,
            vendor_commitments=vendor_commitments,
            parsed_summary=parsed_summary,
            today=ref_today,
        )

    try:
        trace: List[AgentTraceStep] = []
        strategy = _llm_replan_mastermind(
            event_name=event_name,
            event_type=event_type,
            location=location,
            change_description=change_description,
            original_budget=original_budget,
            revised_budget=revised_budget,
            original_date=original_date,
            revised_date=revised_date,
            original_guests=original_guests,
            revised_guests=revised_guests,
            categories=base_categories,
            actual_expenses=actual_expenses,
            vendor_commitments=vendor_commitments,
        )
        trace.append(
            AgentTraceStep(
                agent="Mastermind",
                role="Event Strategist",
                round=1,
                status="completed",
                summary=strategy.description,
                findings=strategy.event_pillars + strategy.missed_requirements,
            )
        )

        w1 = _llm_replan_workhorse(
            strategy=strategy,
            event_name=event_name,
            revised_budget=revised_budget,
            revised_date=revised_date,
            revised_guests=revised_guests,
            categories=base_categories,
        )
        revised_categories, r1_changes = _apply_replan_workhorse_adjustments(
            base_categories=base_categories,
            revised_budget=revised_budget,
            original_budget=original_budget,
            scale_up=(revised_budget > original_budget),
            llm_amounts=w1.category_amounts,
        )
        trace.append(
            AgentTraceStep(
                agent="Workhorse",
                role="Execution Planner",
                round=1,
                status="completed",
                summary=w1.rationale or f"Adjusted flexible categories for target budget ₹{revised_budget:,.0f}.",
                findings=[
                    f"Proposed category total: ₹{sum(c['revised_amount'] for c in revised_categories):,.0f} / ₹{revised_budget:,.0f}"
                ],
                changes_made=r1_changes,
            )
        )

        revision_rounds = 0
        final_review: Optional[DevilsAdvocateReview] = None
        validation = None
        validation_dict: Dict[str, Any] = {}
        is_feasible = False
        financial_feasibility: Dict[str, Any] = {}

        for attempt in range(1, MAX_REVISION_ATTEMPTS + 2):
            validation, validation_dict, is_feasible, financial_feasibility, det_issues, det_risks = (
                _audit_replan_deterministically(
                    revised_categories=revised_categories,
                    cat_meta_by_id=cat_meta_by_id,
                    schedule_tasks=schedule_tasks,
                    revised_budget=revised_budget,
                    revised_date=revised_date,
                    revised_guests=revised_guests,
                    original_budget=original_budget,
                    original_date=original_date,
                    original_guests=original_guests,
                    actual_expenses=actual_expenses,
                    vendor_commitments=vendor_commitments,
                    today=ref_today,
                )
            )
            review = _llm_replan_devils_advocate(
                event_name=event_name,
                change_description=change_description,
                revised_budget=revised_budget,
                revised_date=revised_date,
                revised_guests=revised_guests,
                revised_categories=revised_categories,
                deterministic_issues=det_issues,
                deterministic_risks=det_risks,
                round_num=attempt,
            )

            # Enforce PlanForge feasibility authority
            total_proposed = sum(float(c["revised_amount"]) for c in revised_categories)
            has_variable_overrun = (
                revised_budget < original_budget
                and validation.budget_result.is_feasible
                and total_proposed > revised_budget + 0.01
            )
            if (det_issues or has_variable_overrun or not is_feasible) and not review.requires_revision:
                review.requires_revision = True
                review.critical_issues = list(dict.fromkeys(det_issues + review.critical_issues))
                if review.verdict == "approved":
                    review.verdict = "critical_risks" if not is_feasible else "needs_revision"

            review.risks = list(det_risks) + list(review.risks)
            final_review = review

            should_revise = review.requires_revision and revision_rounds < MAX_REVISION_ATTEMPTS
            trace.append(
                AgentTraceStep(
                    agent="Devil's Advocate",
                    role="Critical Reviewer",
                    round=attempt,
                    status="flagged" if (review.requires_revision or not is_feasible) else "completed",
                    summary=review.overall_assessment,
                    findings=[r.title for r in review.risks[:5]],
                    feedback=review.critical_issues or review.recommendations[:3],
                )
            )

            if not should_revise:
                break

            w_rev = _llm_replan_workhorse(
                strategy=strategy,
                event_name=event_name,
                revised_budget=revised_budget,
                revised_date=revised_date,
                revised_guests=revised_guests,
                categories=revised_categories,
                revision_feedback=review.critical_issues or review.recommendations,
            )
            optimized = (
                validation.budget_result.optimized_allocations
                if (revised_budget < original_budget and validation.budget_result.is_feasible)
                else None
            )
            revised_categories, rev_changes = _apply_replan_workhorse_adjustments(
                base_categories=revised_categories,
                revised_budget=revised_budget,
                original_budget=original_budget,
                optimized_allocations=optimized,
                llm_amounts=w_rev.category_amounts,
            )
            revision_rounds += 1
            trace.append(
                AgentTraceStep(
                    agent="Workhorse",
                    role="Execution Planner",
                    round=attempt + 1,
                    status="revised",
                    summary=w_rev.rationale or f"Completed revision #{revision_rounds} addressing Devil's Advocate feedback.",
                    changes_made=rev_changes,
                )
            )

        # Ensure PlanForge LP variable optimization applies if feasible cut was approved directly on round 1
        if (
            revised_budget < original_budget
            and validation is not None
            and validation.budget_result.is_feasible
            and sum(float(c["revised_amount"]) for c in revised_categories) > revised_budget + 0.01
        ):
            revised_categories, _ = _apply_replan_workhorse_adjustments(
                base_categories=revised_categories,
                revised_budget=revised_budget,
                original_budget=original_budget,
                optimized_allocations=validation.budget_result.optimized_allocations,
            )
            _, validation_dict, is_feasible, financial_feasibility, _, _ = _audit_replan_deterministically(
                revised_categories=revised_categories,
                cat_meta_by_id=cat_meta_by_id,
                schedule_tasks=schedule_tasks,
                revised_budget=revised_budget,
                revised_date=revised_date,
                revised_guests=revised_guests,
                original_budget=original_budget,
                original_date=original_date,
                original_guests=original_guests,
                actual_expenses=actual_expenses,
                vendor_commitments=vendor_commitments,
                today=ref_today,
            )

        assert final_review is not None
        explanation = _build_replan_explanation(
            is_feasible=is_feasible,
            financial_is_feasible=financial_feasibility.get("is_feasible", True),
            validation_dict=validation_dict,
            parsed_summary=parsed_summary,
            event_name=event_name,
            actual_expenses=actual_expenses,
            vendor_commitments=vendor_commitments,
            revised_budget=revised_budget,
        )

        return ReplanWorkflowResult(
            revised_categories=revised_categories,
            validation_dict=validation_dict,
            is_feasible=is_feasible,
            financial_feasibility=financial_feasibility,
            explanation=explanation,
            strategy=strategy,
            final_review=final_review,
            agent_trace=trace,
            revision_rounds=revision_rounds,
            unresolved_risks=final_review.risks,
            recommendations=final_review.recommendations,
            is_ai_generated=True,
        )
    except Exception as exc:
        logger.warning("Three-agent Groq replan failed (%s); falling back to deterministic workflow.", exc)
        return _run_deterministic_three_agent_replan_fallback(
            event_name=event_name,
            event_type=event_type,
            location=location,
            change_description=change_description,
            original_budget=original_budget,
            revised_budget=revised_budget,
            original_date=original_date,
            revised_date=revised_date,
            original_guests=original_guests,
            revised_guests=revised_guests,
            base_categories=base_categories,
            cat_meta_by_id=cat_meta_by_id,
            schedule_tasks=schedule_tasks,
            actual_expenses=actual_expenses,
            vendor_commitments=vendor_commitments,
            parsed_summary=parsed_summary,
            today=ref_today,
            failure_reason=type(exc).__name__,
        )
