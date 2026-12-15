# Orchestrix AI

Plan events across budgets, task dependencies, deadlines, and vendor commitments with three-stage AI synthesis and deterministic constraint checks.

- **Live App:** <https://frontend-chi-pied-48.vercel.app>
- **API Health Check:** <https://orchestrix-api-5wfl.onrender.com/api/health>
- **API Docs:** <https://orchestrix-api-5wfl.onrender.com/api/docs>
- **Repository:** <https://github.com/saurabhkun/Orchestrix>
- **Evaluator Account:** `evaluator@orchestrix.ai` / `OrchestrixDemo@2026` (one-click **Quick Evaluator Login** on `/login` once pushed)

---

## The Problem and What Orchestrix Does

Event organizers have to coordinate budgets, mandatory deposits, prerequisite tasks, and vendor deadlines at the same time, while LLM planners often invent numbers or propose impossible schedules. Orchestrix AI puts event budgets, expenses, dependency-ordered tasks, vendor checklists, conversational/voice planning, event-day run-of-show, and a Canva-style invitation editor in one workspace. Drafts and replan proposals are generated sequentially across three prompt roles (**Mastermind**, **Workhorse**, and **Devil's Advocate**) and verified by **PlanForge**, a deterministic backend engine built with Google OR-Tools and topological scheduling. Infeasible budgets, circular dependencies, or replans that violate committed vendor exposure are blocked before any database write occurs.

---

## Screenshots

Verified captures from the pixel-beige UI in `docs/screenshots/`:

| Landing Page | Event Planner |
| :---: | :---: |
| ![Landing Page](docs/screenshots/landing-page.png) | ![Event Planner](docs/screenshots/event-planner.png) |

| Three-Agent Handoff Trace | Budget Management |
| :---: | :---: |
| ![Agent Handoff Trace](docs/screenshots/agent-handoff-trace.png) | ![Budget Management](docs/screenshots/budget-management.png) |

| Task Checklist | Vendor Directory |
| :---: | :---: |
| ![Task Checklist](docs/screenshots/task-checklist.png) | ![Vendor Directory](docs/screenshots/vendor-directory.png) |

---

## How the Three Agents Work

`backend/app/services/agent_orchestrator.py` runs up to three sequential prompt roles with Pydantic JSON validation:

- **Mastermind:** Produces event vision, key pillars, milestones, recommended categories, and overlooked requirements (such as permits, power backup, or weather contingency).
- **Workhorse:** Converts the strategy into structured budget categories (preserving user-entered mandatory expenses), tasks with durations and `dependency_ids`, and unverified vendor placeholders.
- **Devil's Advocate:** Audits the draft for budget shortfalls, missing mandatory constraints, tight vendor lead times, and schedule overlaps, returning severity-ranked risks (`critical`, `high`, `medium`, `low`). If `requires_revision` is set, Workhorse revises and Devil's Advocate re-audits up to `MAX_REVISION_ATTEMPTS = 2`.

```mermaid
flowchart LR
    REQ["Planner Input<br/>(Voice, Chat, or Form)"] --> MM["1. Mastermind<br/>Strategy & Overlooked Needs"]
    MM --> WH["2. Workhorse<br/>Budgets, Tasks & Vendors"]
    WH --> DA["3. Devil's Advocate<br/>Risk Audit & Revision Check"]
    DA -->|requires_revision <= 2| WH
    DA -->|Draft Ready| PF["PlanForge Deterministic Checks<br/>OR-Tools CP-SAT + Topological Sort"]
    PF -->|Feasible| SAVE["Organizer Reviews & Saves Event"]
    PF -->|Infeasible| WARN["Surfaces Shortfalls / Conflicts"]
```

---

## Why It Is Trustworthy

- **Deterministic Budget Engine (`backend/app/planforge/budget_engine.py`):** Uses Google OR-Tools `CP-SAT` (`ortools.sat.python.cp_model`) to enforce a positive ceiling, preserve `is_mandatory` categories, lock `is_fixed` costs against silent reductions, and block allocations where mandatory spend exceeds `total_budget`.
- **Deterministic Schedule Engine (`backend/app/planforge/scheduling_engine.py`):** Runs Kahn topological sorting on `dependency_ids` to reject circular dependencies, computes earliest feasible start/end dates from `duration_days`, and flags `impossible_deadlines` when a task finishes after `due_date` or `event_date`.
- **Financial Exposure & Infeasible-Block on Replans (`replan_service.py`):** Computes live exposure as paid expenses plus `booked` or `confirmed` vendor commitments. `POST /api/v1/events/{event_id}/replan/preview` never mutates the database, and `POST /api/v1/events/{event_id}/replan/accept` re-runs validation and blocks any revision that falls below committed exposure or breaks schedule constraints.
- **Explicit Fallback Mode:** When `GROQ_API_KEY` is missing or unavailable, the orchestrator executes a deterministic 3-stage template fallback, sets `is_ai_generated: false`, and displays a notice in the UI. All AI budget splits and vendor notes are labeled as unverified estimates.

---

## Try It in 60 Seconds

1. **Sign in:** Open <https://frontend-chi-pied-48.vercel.app/login>, create an account (or click **Quick Evaluator Login** once the latest auth commit is pushed).
2. **Generate and inspect a plan:** Go to **Planner** (`/planner`), enter an event (or use the conversational/voice planner), click **Generate Plan**, and inspect the `Mastermind -> Workhorse -> Devil's Advocate` handoff, severity-sorted risks, and PlanForge checks before saving.
3. **Test a replan block or budget change:** Open **AI Workspace** (`/workspace`) and preview a sharp budget cut below mandatory/committed spend to see PlanForge block acceptance, or explore **Budget** (`/budget`), **Vendors** (`/vendors`), **Event Day** (`/event-day`), and **Creative Studio** (`/creative`).

---

## Run Locally

### 1. Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item ..\.env.example .env
alembic upgrade head
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

- Health endpoint: <http://127.0.0.1:8000/api/health>
- OpenAPI docs: <http://127.0.0.1:8000/api/docs>

### 2. Frontend

```powershell
cd frontend
npm ci
npm run dev
```

- Local app URL: <http://localhost:5173> (Vite proxies `/api` to `http://localhost:8000` when `VITE_API_URL` is unset).

### 3. Environment Variables (No Secrets)

```dotenv
DATABASE_URL=sqlite:///./orchestrix.db
JWT_SECRET_KEY=replace_with_a_strong_random_secret
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
COOKIE_SECURE=false
COOKIE_SAMESITE=lax

# Optional external services (fallbacks active when omitted)
GROQ_API_KEY=your_groq_api_key_here
GEMINI_API_KEY=your_gemini_api_key_here
GOOGLE_MAPS_API_KEY=your_google_maps_api_key_here
BREVO_API_KEY=your_brevo_api_key_here
MAIL_FROM=no-reply@example.com
FRONTEND_URL=http://localhost:5173
ADMIN_EMAILS=admin@example.com
```

### 4. Tests and Build

- **Backend tests (`backend/`):** `python -m pytest tests/ -q` (run inside an activated `.venv` with `alembic` installed; in the latest verification run with `test_deployment_config.py` excluded due to global Python's `alembic` folder name collision, **123 tests passed**, `0` failed).
- **Frontend lint & build (`frontend/`):** `npm run lint` (`0` errors, `30` warnings) and `npm run build` (`tsc -b && vite build` passed).
- **Frontend unit tests (`frontend/`):** `node --test tests/voiceFixes.test.mjs tests/creativeEditor.test.mjs` (`4` passed, `0` failed).

---

## Architecture and Tech Stack

```mermaid
flowchart TB
    SPA["React 19 + TypeScript + Vite SPA<br/>Tailwind CSS v4, Canvas Studio, AudioWorklet"] -->|"/api/v1 REST + Cookie / Bearer JWT"| API["FastAPI Backend"]
    SPA -.->|"Ephemeral Token WebSocket"| LIVE["Gemini Live API"]

    API --> AUTH["Auth, Demo Login, Reset & Admin Guard<br/>PyJWT HS256 + bcrypt + Brevo"]
    AUTH --> SVC["Services: events, replan, financial,<br/>event_day, creative_studio, vendor_discovery, community"]

    SVC --> ORCH["agent_orchestrator<br/>Groq SDK or 3-Stage Fallback"]
    SVC --> EXT["Google Places (New) & Gemini Image Preview"]
    SVC --> PF["PlanForge: OR-Tools CP-SAT + Kahn Topological Sort"]
    SVC --> DB["SQLAlchemy 2.0 + Alembic -> SQLite / PostgreSQL"]
```

| Layer | Stack |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 6, Vite 8, Tailwind CSS v4, React Router v7, Recharts 3, Framer Motion, HTML5 Canvas, AudioWorklet, Oxlint |
| **Backend** | Python 3.12, FastAPI 0.115.5, Pydantic v2, SQLAlchemy 2.0, Alembic 1.14, PyJWT, bcrypt, `httpx` |
| **AI & Solvers** | Groq SDK (`meta-llama/llama-4-scout-17b-16e-instruct` + fallback models), Gemini Live & `gemini-2.5-flash-image`, Google Places (New), Google OR-Tools 9.12 (`cp_model`), Kahn topological sort |
| **Database & Hosting** | PostgreSQL (`psycopg[binary]`) in production, SQLite locally, Vercel (frontend), Render (backend) |

---

## Deployment

- **Production Split Setup (Current):**
  - **Frontend (`frontend/vercel.json`):** Deployed on Vercel with SPA fallback rewrites (`/(.*) -> /index.html`) and `VITE_API_URL=https://orchestrix-api-5wfl.onrender.com`.
  - **Backend (`render.yaml`):** Deployed on Render Python `3.12.8` with build command `pip install --upgrade pip && pip install -r requirements.txt`, start command `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check `/api/health`, `COOKIE_SECURE="true"`, `COOKIE_SAMESITE="none"`, hosted PostgreSQL `DATABASE_URL`, `JWT_SECRET_KEY`, `CORS_ORIGINS`, and optional `GROQ_API_KEY` / `GEMINI_API_KEY` / `GOOGLE_MAPS_API_KEY` / `BREVO_API_KEY`.
- **Single-Repo Vercel Alternative (`vercel.json` + `api/index.py`):** Builds `frontend/dist` and routes `/api/*` to the FastAPI ASGI wrapper in `api/index.py`, storing replan preview tokens in `replan_previews`.

---

## Limitations and Next Steps

### Current Limitations

- **Guest Count Not Validated:** Guest count changes can be previewed and applied, but PlanForge does not enforce venue capacity or per-plate catering constraints.
- **Manual Vendor Checklist & Unverified Quotes:** Google Places search discovers real businesses and contact details, but Google Places does not provide live event package pricing or availability; saved vendor records remain an organizer-maintained checklist, and AI-suggested figures are unverified estimates.
- **Vercel SQLite Fallback Is Ephemeral:** Without an external PostgreSQL `DATABASE_URL`, the single-repo Vercel serverless setup falls back to `/tmp/orchestrix.db`, which resets across cold instances.
- **External API Key Dependencies:** Live Groq inference, Gemini Live voice, Gemini image previews, Google Places lookups, and Brevo reset emails require their respective environment keys.

### Next Steps

- Add per-guest catering and venue capacity constraints to PlanForge.
- Connect Event-Day overdue alerts to scheduled email and push notifications.
- Export complete PDF/CSV event dossiers (budget tables, topological timeline, and run-of-show) alongside Creative Studio's PNG/JPG/PDF exports.
- Add multi-organizer collaboration and vendor quote attachment storage.

---

## Built with AI

Orchestrix AI was designed and iterated using AI-assisted engineering workflows alongside manual architecture reviews and deterministic test suites. Prompt logs and workflow notes are tracked in [PROMPTS.md](PROMPTS.md) (add `PROMPTS.md` at the repository root if not yet committed).

### Contributors

- [@saurabhkun](https://github.com/saurabhkun)
- [@samruddhi-space](https://github.com/samruddhi-space)
