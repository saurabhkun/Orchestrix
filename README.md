# Orchestrix AI

Plan events across budgets, task dependencies, deadlines, and vendor commitments with three-stage AI synthesis and deterministic constraint checks.

- **Live App:** <https://frontend-chi-pied-48.vercel.app>
- **API Health Check:** <https://orchestrix-api-5wfl.onrender.com/api/health>
- **API Docs:** <https://orchestrix-api-5wfl.onrender.com/api/docs>
- **Repository:** <https://github.com/saurabhkun/Orchestrix>
- **Evaluator Account:** `evaluator@orchestrix.ai` / `OrchestrixDemo@2026` (one-click **Quick Evaluator Login** on `/login` once pushed)
- **Demo video:** [<https://youtu.be/YOUR_VIDEO_ID>](https://youtu.be/RMrw6_axggM)
---

## The Problem and What Orchestrix Does

Event organizers have to coordinate budgets, mandatory deposits, prerequisite tasks, and vendor deadlines at the same time, while LLM planners often invent numbers or propose impossible schedules. Orchestrix AI puts event budgets, expenses, dependency-ordered tasks, vendor checklists, conversational/voice planning, event-day run-of-show, and a Canva-style invitation editor in one workspace. Drafts and replan proposals are generated sequentially across three prompt roles (**Mastermind**, **Workhorse**, and **Devil's Advocate**) and verified by **PlanForge**, a deterministic backend engine built with Google OR-Tools and topological scheduling. Infeasible budgets, circular dependencies, or replans that violate committed vendor exposure are blocked before any database write occurs.

---

## Features

Full feature details, limits, and how-to steps are documented in [docs/FEATURES.md](docs/FEATURES.md).

| Group | Feature | What it does | Route | How it works | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Planning** | Conversational & Voice Planner | Chat or speak (English, Hindi, Marathi, Hinglish) to fill brief and draft | `/planner` | AI (Groq / Gemini Live WebSocket) + PlanForge | Partial (needs `GEMINI_API_KEY` for live voice) |
| **Planning** | Classic AI & Hybrid Draft | Generate 3-agent draft, edit categories/tasks before saving | `/planner` | AI (Groq) + deterministic fallback + PlanForge | Working |
| **Planning** | Manual Baseline | Create an empty event baseline without AI | `/planner` | Deterministic (`POST /events/`) | Working |
| **Execution** | Dashboard | Deadlines, deduplicated risks, budget bars, task toggles, calendar | `/dashboard` | Deterministic aggregation | Working |
| **Execution** | My Events | Search, filter, switch active event, or delete events | `/events` | Deterministic CRUD | Working |
| **Execution** | Tasks & Timeline | Checklist with dependencies + Kahn topological execution order | `/tasks`, `/timeline` | Deterministic (Kahn topological sort) | Working |
| **Execution** | Event Day Command Center | Countdown, hourly run-of-show conflicts, alerts, contingencies, assistant | `/event-day` | Deterministic DB + AI assistant (Groq/fallback) | Working (in-app alerts only) |
| **Execution** | AI Workspace & Settings | Replan preview/accept, `PlanVersion` history, metadata/notes settings | `/workspace`, `/settings` | AI replan + PlanForge exposure checks | Working |
| **Budget & Vendors** | Budget & Expenses | Ceiling, allocations, mandatory/fixed locks, expenses, donut + text chart | `/budget` | Deterministic (`financial_service`) | Working |
| **Budget & Vendors** | Vendors & AI Discovery | Checklist, Google Places search, lazy contacts, NL ranking & comparison | `/vendors` | Deterministic DB + Google Places + AI ranking | Partial (needs `GOOGLE_MAPS_API_KEY` for live search) |
| **Creative Studio** | Theme, Decor & Moodboard | Palette, typography, 5-area decor blueprint, swaps, AI visual preview | `/creative` | AI (Groq / Cloudflare FLUX.1 schnell / Gemini fallback) + template fallback | Partial (optional AI art has a daily free limit; needs Cloudflare or Gemini key) |
| **Creative Studio** | Invitation & Poster Canvas | 6 templates (incl. Marathi/Hindi), shapes, uploads, undo/redo, PNG/JPG/PDF | `/creative` | Template + HTML5 Canvas (deterministic) + AI Art | Working |
| **Showcase & Support** | Community, Reviews & Support | Galleries, before/after, verified-event reviews, stories, FAQs, moderation | `/community` | Real user DB submissions + static FAQs | Working (FAQs static; moderation via `ADMIN_EMAILS`) |
| **Platform** | Auth, Demo Login & Reset | Register, login, 1-click evaluator login, Brevo password reset, isolation | `/login`, `/signup`, `/forgot-password`, `/reset-password` | Deterministic JWT/`bcrypt` + Brevo HTTPS | Partial (needs `BREVO_API_KEY` for reset emails) |

---

## Screenshots

Verified captures from the pixel-beige UI in `docs/screenshots/`:

| Landing Page | Dashboard |
| :---: | :---: |
| ![Landing Page](docs/screenshots/landing-page.png) | ![Dashboard](docs/screenshots/dashboard.png) |

| Event Planner | Three-Agent Handoff Trace |
| :---: | :---: |
| ![Event Planner](docs/screenshots/event-planner.png) | ![Agent Handoff Trace](docs/screenshots/agent-handoff-trace.png) |

| Budget Management | Task Checklist |
| :---: | :---: |
| ![Budget Management](docs/screenshots/budget-management.png) | ![Task Checklist](docs/screenshots/task-checklist.png) |

| Vendor Directory | Creative Studio Canvas |
| :---: | :---: |
| ![Vendor Directory](docs/screenshots/vendor-directory.png) | ![Creative Studio Canvas](docs/screenshots/creative-studio-canvas.png) |

| Creative Studio Theme & Decor | Showcase & Support |
| :---: | :---: |
| ![Creative Studio Theme](docs/screenshots/creative-studio-theme.png) | ![Showcase & Support](docs/screenshots/showcase-support.png) |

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

1. **Sign in:** Open <https://frontend-chi-pied-48.vercel.app/login> and click **Quick Evaluator Login** (`evaluator@orchestrix.ai` / `OrchestrixDemo@2026`), or create your own account.
2. **Generate and inspect a plan:** Go to **Planner** (`/planner`), enter an event (or use the conversational/voice planner), click **Generate Plan**, and inspect the `Mastermind -> Workhorse -> Devil's Advocate` handoff, severity-sorted risks, and PlanForge checks before saving.
3. **Test a replan block or budget change:** Open **AI Workspace** (`/workspace`) and preview a sharp budget cut below mandatory/committed spend to see PlanForge block acceptance, or explore **Budget** (`/budget`), **Vendors** (`/vendors`), **Event Day** (`/event-day`), and **Creative Studio** (`/creative`).

---

## How It Was Built

- **Tools & Roles:** **Antigravity** implemented and verified the FastAPI backend, three-agent orchestrator, PlanForge constraint engines, frontend integrations, and automated tests. **Claude** guided the UI direction, design-system avoid-list, and step-by-step frontend redesign prompts. **Groq** runs the three-agent synthesis and replan parsing at runtime (with deterministic fallback).
- **Contributors:** [@saurabhkun](https://github.com/saurabhkun) and [@samruddhi-space](https://github.com/samruddhi-space).
- **Order of Work:** Multi-page route separation (`/`, `/login`, `/signup`, workspace routes) -> pixel-beige retro design system -> Steps 1 to 4 frontend redesign (Auth, Dashboard, Planner/Workspace, Settings/Budget/Vendors) -> Google Places vendor discovery, Brevo password reset, Conversational/Gemini Live voice planner, Event-Day Assistant, Creative Studio canvas editor, and one-click evaluator login.
- **Mistakes Caught Along the Way:**
  - Removed a Settings diagnostic panel that hardcoded `"SQLite"` even when connected to PostgreSQL.
  - Removed duplicate risk rendering on the Dashboard and fixed mismatched `v1` vs `v2` budget totals on the landing page.
  - Added explicit `is_ai_generated: false` fallback banners and `"unverified estimates"` notices so untested AI outputs are never presented as confirmed quotes.
  - Fixed `event_service.py` omitting `preferences` in event summary responses, plus 6 Creative Studio canvas QA defects (upload gallery overwrite, locked-element edits, inline text undo, mobile auto-fit zoom, `object-cover` export, and autosave list sync).

---

## Key Prompts

Six real prompts from runtime and development (see [PROMPTS.md](PROMPTS.md) for the full prompt log and JSON schemas):

1. **Runtime: Mastermind (`backend/app/services/agent_orchestrator.py`):**
   > `You are MASTERMIND (Agent 1: Event Strategist) in Orchestrix AI. Understand the organizer's requirements, design a cohesive event strategy, and identify critical requirements the user may have overlooked (permits, power backup, dietary needs, contingency, accessibility, weather backup). Respond ONLY with valid JSON.`
   - Produced: Structured `MastermindStrategy` JSON (pillars, missed requirements, recommended categories, milestones).
2. **Runtime: Workhorse (`backend/app/services/agent_orchestrator.py`):**
   > `You are WORKHORSE (Agent 2: Execution Planner) in Orchestrix AI. Convert the event strategy into a concrete execution plan with INR budget allocations, actionable tasks with prerequisite dependency indices, staggered deadlines before the event date, and unconfirmed vendor resource categories. Never invent real vendor names or confirmed prices. Respond ONLY with valid JSON.`
   - Produced: `ExecutionPlan` JSON passed to PlanForge for OR-Tools budget and Kahn schedule validation.
3. **Runtime: Devil's Advocate (`backend/app/services/agent_orchestrator.py`):**
   > `You are DEVIL'S ADVOCATE (Agent 3: Critical Reviewer) in Orchestrix AI. Independently critique the proposed event plan. DO NOT rubber-stamp or approve plans blindly. Hunt for budget overruns, underestimated per-guest costs, missing mandatory items, unrealistic deadlines, missing dependencies, vendor bottlenecks, and guest-count/location risks. Respond ONLY with valid JSON.`
   - Produced: `DevilsAdvocateReview` with severity-ranked risks and bounded revision triggers (`<= 2` rounds).
4. **Build: Pixel-Beige Visual Direction:**
   > `THEME: beige, Gen Z, pixel-retro, like a playful planning game, but still a usable product. COLOURS (define as tokens, remove all the dark green): Background #F3E9D7, Cards #FBF5E9, Text and borders #1F1A17, Primary accent #FF6B35, Secondary #B8A1FF, Success #A8D5A2, Risk #D93A2B.`
   - Produced: Replaced the earlier dark-green/serif aesthetic with unified retro design tokens and `8bit` UI primitives.
5. **Build: Step 3 Event Creation & Workspace:**
   > `While generating, show one honest working state. No fake per-agent progress or percentages. Result: show Mastermind, Workhorse and Devil's Advocate as a handoff using the real agent trace, not three identical cards. Say clearly when the deterministic fallback was used, and keep the "estimates are unverified" notice.`
   - Produced: Honest single-spinner generation, real sequential agent handoff view, and explicit fallback/unverified notices in `EventPlannerFlow.tsx` and `AIWorkspace.tsx`.
6. **Build: Step 4 Settings, Budget & Vendors:**
   > `Settings: rename to "Event Settings". Remove the System Diagnostic panel (it hardcodes "SQLite"). Under the form, say plainly that saving updates event details but does not re-plan budgets or task dates, and link to Workspace for re-planning.`
   - Produced: Accurate Event Settings copy, mobile-friendly budget tables with text alternatives for charts, and comparable vendor tables.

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
CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id_here
CLOUDFLARE_API_TOKEN=your_cloudflare_api_token_here
CLOUDFLARE_IMAGE_MODEL=@cf/black-forest-labs/flux-1-schnell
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
| **AI & Solvers** | Groq SDK (`meta-llama/llama-4-scout-17b-16e-instruct` + fallback models), Cloudflare Workers AI (`@cf/black-forest-labs/flux-1-schnell`), Gemini Live & `gemini-2.5-flash-image` fallback, Google Places (New), Google OR-Tools 9.12 (`cp_model`), Kahn topological sort |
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
- **External API Key Dependencies:** Live Groq inference, Cloudflare Workers AI image previews (subject to Cloudflare's daily free-tier neuron limit), Gemini Live voice/image fallback, Google Places lookups, and Brevo reset emails require their respective environment keys.

### Next Steps

- Add per-guest catering and venue capacity constraints to PlanForge.
- Connect Event-Day overdue alerts to scheduled email and push notifications.
- Export complete PDF/CSV event dossiers (budget tables, topological timeline, and run-of-show) alongside Creative Studio's PNG/JPG/PDF exports.
- Add multi-organizer collaboration and vendor quote attachment storage.

---

## Contributors

- [@saurabhkun](https://github.com/saurabhkun)
- [@samruddhi-space](https://github.com/samruddhi-space)
