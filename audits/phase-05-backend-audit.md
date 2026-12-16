# Phase 5 — Backend Audit

## Core structure
- FastAPI routers: auth.py, events.py, budget.py, tasks.py, vendors.py, replan.py
- Middleware: CORS (config-driven), `get_current_user` (cookie OR Bearer + strict `get_user_event_or_404`), `get_token_from_request`, `set_auth_cookie`, `clear_auth_cookie`
- DB: SQLAlchemy 2.0 `Session` per request, scoped `get_db`, async_mode="auto" in pyproject

## Auth & authorization
- `get_user_event_or_404(db, event_id, user_id)`: strict `event.user_id == user_id` → 404 if not owned (prevents enumeration). **Never removed.**
- `set_auth_cookie(response, token)`: HttpOnly cookie; `secure=True` in prod (Render), `secure=False` + `samesite=lax` in dev.
- `clear_auth_cookie(response)`: clears cookie on logout.

## PlanForge validator
- `PlanForgeValidator.validate()`: budget + scheduling unified result (`PlanValidationResult`)
- Budget: OR-Tools CP-SAT + proportional fallback
- Scheduling: Kahn's topo sort + circular dep detection + deadline feasibility + event-date constraint
- Always runs as authoritative gate, even after Groq LLM success.

## Groq & deterministic fallback
- `GroqService` singleton: `is_available` = bool(key present)
- Model fallback chain: configured → llama-4-scout → openai/gpt-oss-20b → llama-3.1-8b-instant → openai/gpt-oss-120b
- `_MAX_RETRIES=1`; on rate limit → break to next model
- All prompts use `response_format={"type": "json_object"}`
- Structured schemas (MastermindStrategy, ExecutionPlan, DevilsAdvocateReview) validate JSON
- Fallback on non-JSON / schema mismatch → deterministic template plan (`FALLBACK_TEMPLATES` from gemini_service)
- All AI paths go through `_audit_plan_deterministically()` → PlanForge → enforcement: "Never let LLM approve if deterministic issues exist"

## Replanning service
- `run_three_agent_replan()`: Mastermind→Workhorse→Devil's Advocate (≤2 revisions); PlanForge and financial floor always checked
- `run_three_agent_replan_fallback()`: deterministic path with template strategy, template workhorse, deterministic audit/revision loop
- Financial: `actual_expenses + vendor_commitments` vs `revised_budget` → `minimum_budget`, `shortfall`, `is_feasible`
- Mandatory/fixed category protection enforced in `_apply_replan_workhorse_adjustments`

## Replan preview tokens
- In-memory dict `_replan_previews` + DB-backed `ReplanPreview` entity (migration `002`)
- Tokens survive cold starts because DB is persistent
- Accept attempt consumes token once, then returns 400 on reuse

## Error handling
- All HTTPExceptions generic (no internal detail leaked to client) — tested in `test_api.py`
- Try/except in every service layer; logger.warning on Groq/LLM failure
- Backward compat: validate_plan endpoint updates latest PlanVersion status

## Dependencies
- No CSRF token used; cookie-based auth relies on SameSite + Secure + HTTPS.
- No rate limiting in FastAPI layer.
