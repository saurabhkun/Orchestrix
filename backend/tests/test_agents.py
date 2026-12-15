"""Tests for the Three-Agent Event Planning Orchestrator (Mastermind, Workhorse, Devil's Advocate)."""
from datetime import date, timedelta

from app.services import agent_orchestrator
from app.services.groq_service import groq_service


def test_deterministic_three_agent_fallback_flags_and_revises_mandatory_expenses(monkeypatch):
    monkeypatch.setattr(groq_service, "_available", False)
    future_date = (date.today() + timedelta(days=45)).isoformat()

    result = agent_orchestrator.run_three_agent_planning(
        event_type="wedding",
        event_name="Aarav & Meera Wedding",
        total_budget=500000.0,
        guest_count=200,
        event_date=future_date,
        location="Jaipur",
        mandatory_expenses=[{"name": "Heritage Fort Deposit", "amount": 150000.0}],
    )

    assert result.is_ai_generated is False
    assert result.revision_rounds == 1
    agents_seen = [step.agent for step in result.agent_trace]
    assert "Mastermind" in agents_seen
    assert "Workhorse" in agents_seen
    assert "Devil's Advocate" in agents_seen
    assert any(step.status == "revised" for step in result.agent_trace)

    # Mandatory expense must be locked in as mandatory + fixed after Workhorse revision
    cat_names = {c.name: c for c in result.execution_plan.budget_categories}
    assert "Heritage Fort Deposit" in cat_names
    assert cat_names["Heritage Fort Deposit"].is_mandatory is True
    assert cat_names["Heritage Fort Deposit"].is_fixed is True
    assert cat_names["Heritage Fort Deposit"].allocated_amount == 150000.0
    assert sum(c.allocated_amount for c in result.execution_plan.budget_categories) <= 500000.0 + 0.01


def test_deterministic_fallback_reports_critical_risk_on_infeasible_budget(monkeypatch):
    monkeypatch.setattr(groq_service, "_available", False)
    future_date = (date.today() + timedelta(days=30)).isoformat()

    result = agent_orchestrator.run_three_agent_planning(
        event_type="corporate",
        event_name="Tight Summit",
        total_budget=50000.0,
        guest_count=300,
        event_date=future_date,
        location="Bengaluru",
        mandatory_expenses=[{"name": "Auditorium Lease", "amount": 80000.0}],
    )

    assert result.final_review.verdict == "critical_risks"
    assert result.final_review.requires_revision is True
    assert any(r.severity in ("critical", "high") for r in result.unresolved_risks)


def test_llm_three_agent_collaboration_caps_revisions_at_two(monkeypatch):
    monkeypatch.setattr(groq_service, "_available", True)
    future_date = (date.today() + timedelta(days=60)).isoformat()
    call_log = []

    def fake_chat_json(messages, *, label="groq call"):
        call_log.append(label)
        if label == "agent_1_mastermind":
            return {
                "theme": "Royal Botanical Gala",
                "description": "An outdoor botanical gala.",
                "event_pillars": ["Eco-friendly decor", "Regional menu"],
                "missed_requirements": ["Power generator backup", "Sound curfew permit"],
                "recommended_categories": ["Venue", "Catering", "Contingency Reserve"],
                "key_milestones": ["Book Venue", "Lock Catering"],
                "strategy_notes": "Focus on outdoor lighting.",
            }
        if label == "agent_2_workhorse":
            return {
                "theme": "Royal Botanical Gala",
                "description": "Actionable gala plan.",
                "budget_categories": [
                    {"name": "Venue", "allocated_amount": 100000, "is_mandatory": True, "is_fixed": True, "notes": "Est."},
                    {"name": "Catering", "allocated_amount": 120000, "is_mandatory": True, "is_fixed": False, "notes": "Est."},
                    {"name": "Contingency Reserve", "allocated_amount": 30000, "is_mandatory": False, "is_fixed": False, "notes": "Est."},
                ],
                "tasks": [
                    {"name": "Book Venue", "description": "Lock grounds", "priority": "critical", "duration_days": 3, "is_milestone": True, "depends_on_indices": []},
                    {"name": "Confirm Catering", "description": "Menu tasting", "priority": "high", "duration_days": 2, "is_milestone": False, "depends_on_indices": [0]},
                    {"name": "Generator Setup", "description": "Power backup", "priority": "high", "duration_days": 1, "is_milestone": False, "depends_on_indices": [0]},
                ],
                "vendor_categories": [
                    {"category": "Venue", "notes": "Outdoor lawn", "estimated_cost": 100000},
                ],
                "planning_notes": "All costs are estimates.",
            }
        if label.startswith("agent_3_devils_advocate"):
            # Repeatedly flag revision to ensure orchestrator caps revisions at MAX_REVISION_ATTEMPTS (2)
            return {
                "verdict": "needs_revision",
                "overall_assessment": "Catering buffer and generator testing need tightening.",
                "critical_issues": ["Add explicit generator test window"],
                "risks": [
                    {
                        "severity": "medium",
                        "category": "operations",
                        "title": "Outdoor Power Dependency",
                        "description": "Outdoor lighting requires backup power.",
                        "mitigation": "Schedule pre-event generator test.",
                        "source": "devils_advocate",
                    }
                ],
                "recommendations": ["Test generator 24h prior"],
                "requires_revision": True,
            }
        raise AssertionError(f"Unexpected call label: {label}")

    monkeypatch.setattr(groq_service, "chat_json", fake_chat_json)

    result = agent_orchestrator.run_three_agent_planning(
        event_type="corporate",
        event_name="Botanical Gala",
        total_budget=300000.0,
        guest_count=150,
        event_date=future_date,
        location="Pune",
    )

    assert result.is_ai_generated is True
    assert result.revision_rounds == 2
    assert call_log.count("agent_1_mastermind") == 1
    assert call_log.count("agent_2_workhorse") == 3  # 1 initial + 2 revisions
    assert sum(1 for c in call_log if c.startswith("agent_3_devils_advocate")) == 3
    assert any(r.title == "Outdoor Power Dependency" for r in result.unresolved_risks)


def test_llm_failure_falls_back_gracefully(monkeypatch):
    monkeypatch.setattr(groq_service, "_available", True)

    def broken_chat_json(messages, *, label="groq call"):
        raise RuntimeError("Simulated Groq outage")

    monkeypatch.setattr(groq_service, "chat_json", broken_chat_json)
    future_date = (date.today() + timedelta(days=40)).isoformat()

    result = agent_orchestrator.run_three_agent_planning(
        event_type="birthday",
        event_name="Fallback Party",
        total_budget=100000.0,
        guest_count=50,
        event_date=future_date,
        location="Mumbai",
    )

    assert result.is_ai_generated is False
    assert len(result.agent_trace) >= 3
    assert any("RuntimeError" in rec for rec in result.recommendations)


def test_deterministic_three_agent_replan_flags_overrun_and_revises(monkeypatch):
    monkeypatch.setattr(groq_service, "_available", False)
    future_date = (date.today() + timedelta(days=45)).isoformat()

    res = agent_orchestrator.run_three_agent_replan(
        event_name="Tech Mixer",
        event_type="corporate",
        location="Bengaluru",
        change_description="Reduce budget to 150000 and add 20 guests",
        original_budget=200000.0,
        revised_budget=150000.0,
        original_date=future_date,
        revised_date=future_date,
        original_guests=100,
        revised_guests=120,
        categories=[
            {"id": "c1", "name": "Mandatory Venue", "allocated_amount": 120000.0, "is_mandatory": True, "is_fixed": True, "min_amount": 0.0, "max_amount": None},
            {"id": "c2", "name": "Variable Decor", "allocated_amount": 80000.0, "is_mandatory": False, "is_fixed": False, "min_amount": 0.0, "max_amount": None},
        ],
        schedule_tasks=[],
        actual_expenses=0.0,
        vendor_commitments=0.0,
        parsed_summary="Reduced budget to 150,000.",
    )

    assert res.is_feasible is True
    assert res.revision_rounds == 1
    agents = [s.agent for s in res.agent_trace]
    assert agents == ["Mastermind", "Workhorse", "Devil's Advocate", "Workhorse", "Devil's Advocate"]
    by_name = {c["name"]: c["revised_amount"] for c in res.revised_categories}
    assert by_name["Mandatory Venue"] == 120000.0
    assert by_name["Variable Decor"] == 30000.0


def test_fallback_replan_parser_handles_percentages_and_guest_doubling():
    parsed_cut = groq_service._fallback_parse_replan(
        change_description="Cut total budget by 30% to 350000 while keeping Mandatory Venue untouched.",
        current_budget=500000.0,
        current_date="2027-06-01",
        current_guest_count=200,
    )
    assert parsed_cut["new_budget"] == 350000.0

    parsed_pct_only = groq_service._fallback_parse_replan(
        change_description="Reduce budget by 30% due to sponsor pullout.",
        current_budget=500000.0,
        current_date="2027-06-01",
        current_guest_count=200,
    )
    assert parsed_pct_only["new_budget"] == 350000.0

    parsed_guests = groq_service._fallback_parse_replan(
        change_description="Double expected attendee count from 200 to 400 without changing the total budget.",
        current_budget=500000.0,
        current_date="2027-06-01",
        current_guest_count=200,
    )
    assert parsed_guests["new_guest_count"] == 400
    assert parsed_guests["new_budget"] is None


def test_groq_service_falls_back_across_models_on_not_found(monkeypatch):
    import types
    import httpx
    import groq as groq_sdk

    attempted = []

    class DummyCompletions:
        def create(self, *, model, **kwargs):
            attempted.append(model)
            if model == "retired-model-id":
                req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
                raise groq_sdk.NotFoundError(
                    "Model not found",
                    response=httpx.Response(404, request=req),
                    body=None,
                )
            msg = types.SimpleNamespace(content='{"ok": true}')
            return types.SimpleNamespace(choices=[types.SimpleNamespace(message=msg)])

    fake_client = types.SimpleNamespace(chat=types.SimpleNamespace(completions=DummyCompletions()))
    monkeypatch.setattr(groq_service, "_client", fake_client)
    monkeypatch.setattr(groq_service, "_available", True)
    from app.config import settings
    monkeypatch.setattr(settings, "groq_model", "retired-model-id")

    res = groq_service.chat_json([{"role": "user", "content": "hi"}], label="test_fallback")
    assert res == {"ok": True}
    assert attempted[0] == "retired-model-id"
    assert len(attempted) == 2
    assert any(r.category == "guests" for r in res.unresolved_risks)


def test_llm_three_agent_replan_caps_revisions_and_preserves_mandatory(monkeypatch):
    monkeypatch.setattr(groq_service, "_available", True)
    future_date = (date.today() + timedelta(days=60)).isoformat()
    call_log = []

    def fake_chat_json(messages, *, label="groq call"):
        call_log.append(label)
        if label == "replan_mastermind":
            return {
                "theme": "Trim Variable Decor",
                "description": "Protect venue lock while trimming flexible spend.",
                "event_pillars": ["Protect venue", "Keep audio-visual core"],
                "missed_requirements": ["Confirm caterer minimum headcount clause"],
                "recommended_categories": ["Variable Decor"],
                "key_milestones": ["Reconfirm Venue"],
                "strategy_notes": "Trim Variable Decor only.",
            }
        if label == "replan_workhorse":
            # Even if LLM attempts to cut Mandatory Venue, orchestrator must preserve it
            return {
                "category_amounts": {"Mandatory Venue": 90000, "Variable Decor": 30000},
                "rationale": "Adjusted variable decor.",
            }
        if label == "replan_devils_advocate":
            return {
                "verdict": "needs_revision",
                "overall_assessment": "Need extra buffer review.",
                "critical_issues": ["Double check vendor cancellation penalty"],
                "risks": [
                    {
                        "severity": "medium",
                        "category": "vendors",
                        "title": "Decor scope reduction",
                        "description": "Cutting decor by 62% may trigger minimum-order fee.",
                        "mitigation": "Confirm updated quote with decorator.",
                        "source": "devils_advocate",
                    }
                ],
                "recommendations": ["Get written decorator addendum"],
                "requires_revision": True,
            }
        raise AssertionError(f"Unexpected call label: {label}")

    monkeypatch.setattr(groq_service, "chat_json", fake_chat_json)

    res = agent_orchestrator.run_three_agent_replan(
        event_name="Gala",
        event_type="corporate",
        location="Delhi",
        change_description="Reduce budget to 150000",
        original_budget=200000.0,
        revised_budget=150000.0,
        original_date=future_date,
        revised_date=future_date,
        original_guests=100,
        revised_guests=100,
        categories=[
            {"id": "c1", "name": "Mandatory Venue", "allocated_amount": 120000.0, "is_mandatory": True, "is_fixed": True, "min_amount": 0.0, "max_amount": None},
            {"id": "c2", "name": "Variable Decor", "allocated_amount": 80000.0, "is_mandatory": False, "is_fixed": False, "min_amount": 0.0, "max_amount": None},
        ],
        schedule_tasks=[],
        actual_expenses=0.0,
        vendor_commitments=0.0,
        parsed_summary="Reduced budget.",
    )

    assert res.is_ai_generated is True
    assert res.revision_rounds == 2
    assert call_log.count("replan_mastermind") == 1
    assert call_log.count("replan_workhorse") == 3
    assert call_log.count("replan_devils_advocate") == 3
    by_name = {c["name"]: c["revised_amount"] for c in res.revised_categories}
    assert by_name["Mandatory Venue"] == 120000.0
    assert by_name["Variable Decor"] == 30000.0


def test_fallback_replan_parser_handles_percentages_and_guest_doubling():
    parsed_cut = groq_service._fallback_parse_replan(
        change_description="Cut total budget by 30% to 350000 while keeping Mandatory Venue untouched.",
        current_budget=500000.0,
        current_date="2027-06-01",
        current_guest_count=200,
    )
    assert parsed_cut["new_budget"] == 350000.0

    parsed_pct_only = groq_service._fallback_parse_replan(
        change_description="Reduce budget by 30% due to sponsor pullout.",
        current_budget=500000.0,
        current_date="2027-06-01",
        current_guest_count=200,
    )
    assert parsed_pct_only["new_budget"] == 350000.0

    parsed_guests = groq_service._fallback_parse_replan(
        change_description="Double expected attendee count from 200 to 400 without changing the total budget.",
        current_budget=500000.0,
        current_date="2027-06-01",
        current_guest_count=200,
    )
    assert parsed_guests["new_guest_count"] == 400
    assert parsed_guests["new_budget"] is None


def test_groq_service_falls_back_across_models_on_not_found(monkeypatch):
    import types
    import httpx
    import groq as groq_sdk

    attempted = []

    class DummyCompletions:
        def create(self, *, model, **kwargs):
            attempted.append(model)
            if model == "retired-model-id":
                req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
                raise groq_sdk.NotFoundError(
                    "Model not found",
                    response=httpx.Response(404, request=req),
                    body=None,
                )
            msg = types.SimpleNamespace(content='{"ok": true}')
            return types.SimpleNamespace(choices=[types.SimpleNamespace(message=msg)])

    fake_client = types.SimpleNamespace(chat=types.SimpleNamespace(completions=DummyCompletions()))
    monkeypatch.setattr(groq_service, "_client", fake_client)
    monkeypatch.setattr(groq_service, "_available", True)
    from app.config import settings
    monkeypatch.setattr(settings, "groq_model", "retired-model-id")

    res = groq_service.chat_json([{"role": "user", "content": "hi"}], label="test_fallback")
    assert res == {"ok": True}
    assert attempted[0] == "retired-model-id"
    assert len(attempted) == 2


def test_groq_service_falls_back_on_bad_request_error(monkeypatch):
    import types
    import httpx
    import groq as groq_sdk

    attempted = []

    class DummyCompletions:
        def create(self, *, model, **kwargs):
            attempted.append(model)
            if model == "meta-llama/llama-4-scout-17b-16e-instruct":
                req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
                raise groq_sdk.BadRequestError(
                    "Model decommissioned",
                    response=httpx.Response(400, request=req),
                    body={"error": {"code": "model_decommissioned", "message": "Deprecated"}},
                )
            msg = types.SimpleNamespace(content='{"ok": true}')
            return types.SimpleNamespace(choices=[types.SimpleNamespace(message=msg)])

    fake_client = types.SimpleNamespace(chat=types.SimpleNamespace(completions=DummyCompletions()))
    monkeypatch.setattr(groq_service, "_client", fake_client)
    monkeypatch.setattr(groq_service, "_available", True)
    from app.config import settings
    monkeypatch.setattr(settings, "groq_model", "meta-llama/llama-4-scout-17b-16e-instruct")

    res = groq_service.chat_json([{"role": "user", "content": "hi"}], label="test_bad_request_fallback")
    assert res == {"ok": True}
    assert attempted[0] == "meta-llama/llama-4-scout-17b-16e-instruct"
    assert attempted[1] == "llama-3.3-70b-versatile"
