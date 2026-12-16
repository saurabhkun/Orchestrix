# Phase 3 — Current Project Architecture

Frontend (`frontend/src`):
- `pages/` LandingPage, Dashboard, AIWorkspace, Budget, Tasks, Timeline, Vendors, MyEvents, Settings
- `components/` AgentWorkflowPanel, AuthModal, CreateEventModal, MiniCalendar, Sidebar, Topbar
- `context/` AppContext (events/activeEvent), AuthContext (user, token in-memory + cookie)
- `api/client.ts` fetch wrapper with credentials:include, Bearer fallback, `auth:unauthorized` event
- `api/types.ts` shared types (EventItem, AgentWorkflow, RiskItem, etc.)
- `App.tsx` routes + providers; `main.tsx` entry

Backend (`backend/app`):
- `main.py` FastAPI app, CORS middleware, `/api/health`
- `config.py` pydantic-settings (DATABASE_URL, CORS_ORIGINS, JWT, cookies, Groq)
- `core/` security.py (bcrypt/JWT), auth.py (get_current_user, get_user_event_or_404, cookie helpers)
- `api/` auth.py, events.py, budget.py, tasks.py, vendors.py, replan.py
- `models/` event.py, user.py, budget.py, task.py, vendor.py, plan.py (PlanVersion, ActivityRecord, ReplanPreview)
- `schemas/` event/user/budget/task/vendor/plan pydantic models
- `planforge/` budget_engine.py (OR-Tools + proportional fallback), scheduling_engine.py (topo sort, deadlines), validator.py (unified)
- `services/` agent_orchestrator.py (3-agent LLM + deterministic fallback + replan), event_service.py, replan_service.py, groq_service.py, gemini_service.py (templates), financial_service.py

Data flow: Browser → same-origin /api rewrite (Vercel) or VITE_API_URL → FastAPI /api/v1 → services → DB. PlanForge is authoritative feasibility gate; LLM output re-validated deterministically.
