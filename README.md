<div align="center">
  <h1>Orchestrix AI</h1>
  <p><strong>Plan events across budget, deadlines, and vendor commitments with three-stage AI synthesis and deterministic constraint checks.</strong></p>

  <p>
    <a href="https://frontend-chi-pied-48.vercel.app"><strong>Live Application</strong></a>
    &nbsp;&middot;&nbsp;
    <a href="https://orchestrix-api-5wfl.onrender.com/api/docs"><strong>Backend API Docs</strong></a>
    &nbsp;&middot;&nbsp;
    <a href="https://orchestrix-api-5wfl.onrender.com/api/health"><strong>API Health</strong></a>
    &nbsp;&middot;&nbsp;
    <a href="https://github.com/saurabhkun/Orchestrix"><strong>Repository</strong></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/React-19-1F1A17?logo=react&logoColor=FF6B35" alt="React 19">
    <img src="https://img.shields.io/badge/TypeScript-6-1F1A17?logo=typescript&logoColor=B8A1FF" alt="TypeScript">
    <img src="https://img.shields.io/badge/FastAPI-0.115-1F1A17?logo=fastapi&logoColor=A8D5A2" alt="FastAPI">
    <img src="https://img.shields.io/badge/Solver-OR--Tools%20CP--SAT-1F1A17" alt="OR-Tools CP-SAT">
    <img src="https://img.shields.io/badge/LLM-Groq%20%2B%20Fallback-1F1A17" alt="Groq with Deterministic Fallback">
    <img src="https://img.shields.io/badge/Database-PostgreSQL%20%2F%20SQLite-1F1A17?logo=postgresql&logoColor=white" alt="PostgreSQL and SQLite">
  </p>

  <br>
  <img src="docs/screenshots/landing-page.png" alt="Orchestrix AI landing page hero and Royal Garden Wedding interactive sample preview" width="100%">
</div>

---

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [How the Three Agents Work](#how-the-three-agents-work)
- [PlanForge Deterministic Validation](#planforge-deterministic-validation)
- [End-to-End Planning Workflow](#end-to-end-planning-workflow)
- [Screenshots](#screenshots)
- [System Architecture](#system-architecture)
- [Technology Stack](#technology-stack)
- [Repository Structure](#repository-structure)
- [Local Setup](#local-setup)
- [Environment Variables](#environment-variables)
- [Running & Verification](#running--verification)
- [API Reference](#api-reference)
- [Deployment](#deployment)
- [Known Limitations](#known-limitations)
- [Future Improvements](#future-improvements)
- [Contributors & Acknowledgements](#contributors--acknowledgements)

---

## Overview

Coordinating an event requires tracking interlocking budgets, mandatory vendor deposits, task prerequisites, and hard deadlines. Pure spreadsheet tracking leaves risk discovery manual, while pure LLM planners frequently invent numbers or miss impossible schedules.

**Orchestrix AI** brings budgets, expenses, dependency-ordered tasks, vendor checklists, and versioned replanning into one workspace. Structured drafts and revision proposals are generated sequentially across three specialized prompt roles (**Mastermind**, **Workhorse**, and **Devil's Advocate**) and then verified in the backend by **PlanForge**—an internal deterministic validation engine powered by Google OR-Tools and topological graph analysis—before any revision is saved.

- **Frontend (Vercel):** <https://frontend-chi-pied-48.vercel.app>
- **Backend API (Render):** <https://orchestrix-api-5wfl.onrender.com>
- **Source Code:** <https://github.com/saurabhkun/Orchestrix>

---

## Key Features

- **User Authentication & Ownership Isolation:** Self-service registration and sign-in (`bcrypt` password hashing + `PyJWT` HS256 tokens via `HttpOnly` cookies and Bearer token fallback). All event, budget, task, vendor, and replan endpoints verify ownership (`401` when unauthenticated, `404` for inaccessible resources).
- **Manual & AI Planning Modes:** Start from an empty manual baseline or generate an editable draft plan (`POST /api/v1/events/ai-draft`) with optional mandatory fixed expenses before saving.
- **Three-Stage Handoff Visibility:** Inspect the recorded trace (`Mastermind -> Workhorse -> Devil's Advocate`), sorted risks by severity (`critical`, `high`, `medium`, `low`), overlooked requirements, recommendations, and an explicit notice whenever the deterministic fallback ran instead of Groq.
- **Dashboard Summary:** Leads with overdue/upcoming task deadlines and deduplicated risks, followed by budget progress bars, interactive task toggles, vendor status counts, and a compact monthly calendar.
- **Tasks & Topological Timeline:** Filter tasks by status, link prerequisite tasks (`dependency_ids`), toggle completion inline, and view the Kahn topologically sorted execution sequence with conflict and deadline alerts.
- **Budget & Expense Management:** Track total ceiling, allocated totals, actual paid expenses, vendor commitments, and unallocated funds; protect `is_mandatory` and `is_fixed` categories; inspect category shares via an interactive donut chart paired with a full text breakdown.
- **Vendor Directory:** Organizer-maintained vendor checklist tracking service category, contact person, phone/email, estimated vs. actual cost, notes, and booking status (`not_contacted`, `contacted`, `negotiating`, `booked`, `confirmed`, `cancelled`).
- **Safe Natural-Language Replanning:** Request budget, date, or guest changes in plain English, compare active vs. proposed values side by side, and inspect feasibility before accepting. Accepted revisions persist as immutable `PlanVersion` records without overwriting prior history.
- **Event Settings:** Update core event metadata, status, ceiling, and planning notes directly with unsaved-change indicators and an explicit reminder that metadata saves do not automatically recompute schedules or categories.

---

## How the Three Agents Work

Orchestrix AI uses an orchestrated backend pipeline (`backend/app/services/agent_orchestrator.py`), not autonomous background agents. Each request invokes up to three sequential prompt roles with structured Pydantic JSON schemas:

| Role | Responsibility | Outputs Produced |
| :--- | :--- | :--- |
| **Mastermind** | Strategic framing | Theme, event vision, key pillars, milestones, recommended categories, and commonly overlooked requirements (permits, power backup, weather contingency). |
| **Workhorse** | Execution & allocations | Structured budget categories (preserving user-specified mandatory items), preparation tasks with durations, due dates, prerequisite links, and unverified vendor placeholders. |
| **Devil's Advocate** | Critical review | Independent audit of budget shortfalls, missing mandatory constraints, tight vendor lead times, and schedule overlaps. Returns structured feedback and severity-ranked risks. |

- **Bounded Revision Loop:** If Devil's Advocate flags `requires_revision` (e.g., a missing mandatory item or critical schedule gap), Workhorse revises the draft and Devil's Advocate re-audits, capped at `MAX_REVISION_ATTEMPTS = 2`.
- **Groq + Deterministic Fallback:** When `GROQ_API_KEY` is configured, synthesis runs via the Groq SDK (supporting automatic fallback across configured Groq models and JSON validation). When `GROQ_API_KEY` is absent or unavailable, the backend executes a deterministic 3-stage template fallback and sets `is_ai_generated: false`, surfaced explicitly in the UI.
- **Unverified Estimates:** AI-proposed budget splits and vendor notes are explicitly labeled as unverified estimates. Correctness of ceilings, mandatory spend protection, and task ordering is enforced deterministically by PlanForge rather than trusted from LLM text.

---

## PlanForge Deterministic Validation

`backend/app/planforge/` acts as the deterministic validation gate during event creation, `POST /api/v1/events/{event_id}/validate`, and replan preview/acceptance:

1. **Budget Validation & Allocation (`budget_engine.py`):**
   - Uses Google OR-Tools `CP-SAT` (`ortools.sat.python.cp_model`) and deterministic scaling rules.
   - Enforces a positive `total_budget`, preserves `is_mandatory` items, locks `is_fixed` costs against silent reductions, and respects optional `min_amount` / `max_amount` bounds.
   - Detects shortfalls whenever mandatory + fixed requirements exceed the budget ceiling and blocks infeasible revisions.
2. **Schedule & Dependency Validation (`scheduling_engine.py`):**
   - Runs topological sorting across task `dependency_ids` to detect circular dependencies.
   - Computes earliest feasible start/end windows from task durations (`duration_days`) and prerequisite chains.
   - Flags `impossible_deadlines` (tasks whose earliest completion exceeds `due_date`) and tasks pushed past `event_date` as hard conflicts.
3. **Financial Exposure Recheck During Replanning (`financial_service.py` & `replan_service.py`):**
   - Computes live exposure as **paid expenses** plus estimated/committed quotes for vendors in `booked` or `confirmed` status (`cancelled` and unconfirmed vendors are excluded).
   - Rejects replan previews below minimum financial exposure and re-runs this validation on `POST /api/v1/events/{event_id}/replan/accept` so database state never changes on an outdated or infeasible preview.

---

## End-to-End Planning Workflow

```mermaid
flowchart LR
    U[Organizer Sign In] --> C[Event Planner]
    C -->|Manual Mode| M[Empty Baseline Saved]
    C -->|AI Draft Mode| P["POST /events/ai-draft<br/>Mastermind -> Workhorse -> Devil's Advocate"]
    P --> V1[PlanForge Validation]
    V1 --> R[Organizer Reviews & Edits Draft]
    R -->|Accept| S["POST /events/ Saves v1"]
    S --> W["Manage Dashboard, Tasks,<br/>Timeline, Budget & Vendors"]
    W --> RP["AI Workspace: Request Change"]
    RP --> PR["POST /replan/preview<br/>No DB Mutation"]
    PR --> V2{"Feasible & Covers<br/>Financial Exposure?"}
    V2 -->|No| BLK[Show Shortfall / Conflicts<br/>Acceptance Blocked]
    V2 -->|Yes| ACC[Accept Preview]
    ACC --> VER["POST /replan/accept<br/>Saves Immutable PlanVersion"]
```

---

## Screenshots

Verified captures from the deployed application (`TechNova 27` sample plan and live editorial landing view):

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Event Planner &amp; Submission State</strong><br>
      <sub>Grouped inputs, inline validation, mandatory fixed expenses, and a single honest generating indicator.</sub>
      <br><br>
      <img src="docs/screenshots/event-planner.png" alt="Event Planner form during live draft generation" width="100%">
    </td>
    <td width="50%" valign="top">
      <strong>Three-Agent Handoff Trace</strong><br>
      <sub>Sequential Mastermind, Workhorse, and Devil's Advocate outputs with actionable review feedback.</sub>
      <br><br>
      <img src="docs/screenshots/agent-handoff-trace.png" alt="Sequential Mastermind, Workhorse, and Devil's Advocate execution trace" width="100%">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Budget Summary, Categories &amp; Chart</strong><br>
      <sub>Ceiling metrics, category table with constraint rules, donut visualization, and explicit text breakdown.</sub>
      <br><br>
      <img src="docs/screenshots/budget-management.png" alt="Budget summary, categories table, and allocation chart with text breakdown" width="100%">
    </td>
    <td width="50%" valign="top">
      <strong>Task Management &amp; Dependencies</strong><br>
      <sub>Filterable checklist tracking priority badges, milestones, due dates, durations, and inline status changes.</sub>
      <br><br>
      <img src="docs/screenshots/task-checklist.png" alt="Tasks checklist with priorities, milestones, and status selectors" width="100%">
    </td>
  </tr>
  <tr>
    <td colspan="2" valign="top">
      <strong>Vendor Directory</strong><br>
      <sub>Comparable directory with category, estimated/actual quotes, inline booking status dropdowns, contacts, and edit/delete actions.</sub>
      <br><br>
      <img src="docs/screenshots/vendor-directory.png" alt="Vendor directory table showing categories, quotes, booking statuses, and actions" width="100%">
    </td>
  </tr>
</table>

---

## System Architecture

```mermaid
flowchart TB
    Client["React 19 + TypeScript + Vite SPA<br/>Tailwind CSS v4, React Router, Recharts"] -->|"/api/v1 REST + HttpOnly Cookie / Bearer JWT"| FastAPI["FastAPI Backend"]

    FastAPI --> AuthGuard["Auth & Ownership Guard<br/>PyJWT HS256 + bcrypt + get_user_event_or_404"]
    AuthGuard --> Services["Services Layer<br/>event_service, replan_service, financial_service"]

    Services --> Orchestrator["agent_orchestrator<br/>Groq LLM or 3-Stage Fallback"]
    Services --> PlanForge["PlanForge Validator"]
    PlanForge --> BudgetEngine["BudgetConstraintEngine<br/>OR-Tools CP-SAT + Fixed/Mandatory Rules"]
    PlanForge --> ScheduleEngine["SchedulingConstraintEngine<br/>Kahn Topological Sort + Deadline Checks"]

    Services --> ORM["SQLAlchemy 2.0 + Alembic Migrations"]
    ORM --> DB["SQLite (Local Dev) / PostgreSQL (Production)"]
```

---

## Technology Stack

| Layer | Technologies Used |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 6, Vite 8, Tailwind CSS v4, `@ui-sdk/react` / `@ui-sdk/core`, React Router DOM v7, Recharts 3, Framer Motion, Lucide Icons, Oxlint |
| **Backend** | Python 3.12 (`3.10+` compatible), FastAPI `0.115.5`, Uvicorn, Pydantic v2 & `pydantic-settings`, SQLAlchemy `2.0`, Alembic `1.14`, PyJWT, bcrypt, `httpx` |
| **AI & Constraint Solver** | Groq Python SDK (`meta-llama/llama-4-scout-17b-16e-instruct` default with configured fallback models), deterministic template fallback, Google OR-Tools `9.12` (`cp_model`), Kahn topological scheduling |
| **Database & Hosting** | PostgreSQL (`psycopg[binary]`, Neon/Supabase compatible) in production, SQLite for local development, Vercel (frontend / optional serverless API), Render (FastAPI web service) |

---

## Repository Structure

```text
Orchestrix/
├── api/
│   └── index.py                     # Optional Vercel serverless ASGI wrapper
├── backend/
│   ├── alembic/                     # Database migrations (000..002)
│   ├── app/
│   │   ├── api/                     # FastAPI routers: auth, events, budget, tasks, vendors, replan
│   │   ├── core/                    # Password hashing, JWT helpers, ownership checks
│   │   ├── models/                  # SQLAlchemy models (User, Event, Budget, Task, Vendor, Plan)
│   │   ├── planforge/               # BudgetConstraintEngine, SchedulingConstraintEngine, Validator
│   │   ├── schemas/                 # Pydantic request/response schemas
│   │   ├── services/                # Event, financial, Groq/fallback, orchestrator, replan logic
│   │   ├── config.py                # Environment settings
│   │   ├── database.py              # Engine/session setup & PostgreSQL URL normalization
│   │   └── main.py                  # FastAPI app initialization & /api/health
│   ├── tests/                       # Pytest test modules (auth, api, planforge, agents, deployment)
│   ├── alembic.ini
│   ├── pyproject.toml
│   └── requirements.txt
├── docs/
│   └── screenshots/                 # Curated product screenshots used in README
├── frontend/
│   ├── public/                      # Favicon and static landing imagery
│   ├── src/
│   │   ├── api/                     # Fetch client & TypeScript contracts
│   │   ├── components/              # Shared app shell, 8-bit primitives, EventPlannerFlow, AgentWorkflowPanel
│   │   ├── context/                 # AuthContext & AppContext
│   │   ├── data/                    # Shared container constants & landing copy
│   │   ├── pages/                   # Landing, Login, Signup, Dashboard, MyEvents, Planner,
│   │   │                            # AIWorkspace, Budget, Tasks, Timeline, Vendors, Settings, NotFound
│   │   ├── App.tsx                  # Route definitions & ProtectedRoute guard
│   │   └── index.css                # Tailwind v4 & retro token styles
│   ├── .env.example
│   ├── package.json
│   ├── vercel.json
│   └── vite.config.ts               # Local /api -> http://localhost:8000 proxy
├── .env.example                     # Root environment variable template
├── .gitignore
├── .python-version                  # 3.12.8
├── .vercelignore
├── README.md
├── render.yaml                      # Render backend deployment blueprint
├── requirements.txt                 # Root Python deps for single-repo Vercel builds
└── vercel.json                      # Root full-stack Vercel routing config
```

---

## Local Setup

### Prerequisites

- **Python 3.12** recommended (matches `.python-version`; `3.10+` supported, OR-Tools wheels target standard CPython releases)
- **Node.js 20.19+ or 22.12+** and **npm**

### 1. Clone the repository

```bash
git clone https://github.com/saurabhkun/Orchestrix.git
cd Orchestrix
```

### 2. Backend setup

Create a virtual environment inside `backend/`, install dependencies, and prepare your `.env` file:

**Windows (PowerShell):**

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item ..\.env.example .env
```

**macOS / Linux:**

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp ../.env.example .env
```

Apply Alembic migrations from `backend/`:

```bash
alembic upgrade head
```

> If `alembic` is invoked without activating a virtualenv containing `alembic`, ensure `backend/.venv` is active so Python resolves the installed `alembic` CLI rather than the local `backend/alembic/` migration folder.

### 3. Frontend setup

In a second terminal from the repository root:

```bash
cd frontend
npm ci
```

---

## Environment Variables

Configure `backend/.env` using placeholder values below (never commit `.env` files or real credentials):

```dotenv
# Optional: Leave blank to use the built-in 3-stage deterministic template fallback
GROQ_API_KEY=your_groq_api_key_here

# Legacy optional placeholder kept in .env.example
GEMINI_API_KEY=your_gemini_api_key_here

# Local SQLite database (or PostgreSQL connection string)
DATABASE_URL=sqlite:///./orchestrix.db

# Comma-separated frontend origins allowed for credentialed CORS requests
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173

# Authentication & cookie settings
JWT_SECRET_KEY=replace_with_a_strong_random_secret_for_local_or_prod
JWT_ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=1440
COOKIE_SECURE=false
COOKIE_SAMESITE=lax
```

For `frontend/`, leave `VITE_API_URL` unset (or copy `frontend/.env.example` to `frontend/.env` with `VITE_API_URL=` blank) during local development so Vite proxies `/api` requests directly to `http://localhost:8000`. Set `VITE_API_URL` to the backend origin URL only when serving the frontend and backend from different origins.

---

## Running & Verification

### Start the servers locally

1. **Backend** (from `backend/` with `.venv` active):

   ```bash
   python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   ```

   - Interactive OpenAPI docs: <http://127.0.0.1:8000/api/docs>
   - Health endpoint: <http://127.0.0.1:8000/api/health>

2. **Frontend** (from `frontend/`):

   ```bash
   npm run dev
   ```

   - App URL: <http://localhost:5173>

### Verification commands

From `frontend/`:

```bash
npm run lint    # Runs oxlint across frontend/src
npm run build   # Runs TypeScript project check (tsc -b) + Vite production bundle
```

From `backend/` (inside activated `.venv`):

```bash
python -m pytest tests/ -q
```

---

## API Reference

All workspace API endpoints live under `/api/v1` and require an authenticated user session (`access_token` cookie or `Authorization: Bearer <token>` header), except `/auth/*`, `/`, and `/api/health`.

| Domain | Method & Path | Purpose |
| :--- | :--- | :--- |
| **Health** | `GET /api/health` | Service status, database driver (`sqlite`/`postgresql`), Groq availability, PlanForge active status |
| **Auth** | `POST /api/v1/auth/register` | Create user account (`bcrypt`), issue JWT & `HttpOnly` cookie |
| **Auth** | `POST /api/v1/auth/login` | Authenticate credentials and start session |
| **Auth** | `POST /api/v1/auth/logout` | Clear session cookie |
| **Auth** | `GET /api/v1/auth/me` | Fetch authenticated user profile |
| **Events** | `POST /api/v1/events/ai-draft` | Generate editable three-agent draft plan (no DB write) |
| **Events** | `GET`, `POST /api/v1/events/` | List owned events or create a manual/AI event baseline |
| **Events** | `GET`, `PUT`, `DELETE /api/v1/events/{event_id}` | Fetch summary, update metadata/notes, or cascade-delete event |
| **Events** | `POST /api/v1/events/{event_id}/validate` | Run live PlanForge budget & schedule validation |
| **Events** | `GET /api/v1/events/{event_id}/plan-details` | Retrieve saved workflow trace, validation snapshot, and notices |
| **Budget** | `GET /api/v1/events/{event_id}/budget/` | Get ceiling, allocation, actual spend, commitments, and categories |
| **Budget** | `POST /api/v1/events/{event_id}/budget/categories` | Add budget category (supports `PUT` / `DELETE` by ID) |
| **Budget** | `GET`, `POST /api/v1/events/{event_id}/budget/expenses` | List or create line-item expenses (supports `PUT` / `DELETE` by ID) |
| **Tasks** | `GET`, `POST /api/v1/events/{event_id}/tasks/` | List or create tasks with deadlines, duration, milestones, and dependencies |
| **Tasks** | `PUT`, `PATCH /status`, `DELETE /api/v1/events/{event_id}/tasks/{task_id}` | Update task attributes, toggle status, or delete task |
| **Vendors** | `GET`, `POST /api/v1/events/{event_id}/vendors/` | List or create vendor entries |
| **Vendors** | `PUT`, `DELETE /api/v1/events/{event_id}/vendors/{vendor_id}` | Edit vendor quote/contact/status or delete vendor |
| **Replan** | `POST /api/v1/events/{event_id}/replan/preview` | Preview budget/date/guest change without modifying stored event data |
| **Replan** | `POST /api/v1/events/{event_id}/replan/accept` | Re-verify financial exposure and commit preview as a new `PlanVersion` |
| **Replan** | `GET /api/v1/events/{event_id}/replan/history` | List saved plan versions and summaries |

---

## Deployment

Orchestrix AI currently runs a split deployment with **Vercel** (frontend) and **Render** (FastAPI backend), while also supporting single-repo Vercel serverless hosting:

- **Split Deployment (Current Production Setup):**
  - **Frontend (`frontend/vercel.json`):** Deploy `frontend/` as the Vercel root directory with SPA fallback rewrites (`/* -> /index.html`) and `VITE_API_URL=https://orchestrix-api-5wfl.onrender.com`.
  - **Backend (`render.yaml`):** Deploy `backend/` on Render Python `3.12.8`, running `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`, with `DATABASE_URL` (PostgreSQL), `JWT_SECRET_KEY`, `CORS_ORIGINS`, `COOKIE_SECURE="true"`, `COOKIE_SAMESITE="none"`, and optional `GROQ_API_KEY`.
- **Single-Repo Full-Stack Vercel Alternative (`vercel.json` + `api/index.py` + `requirements.txt`):**
  - Builds `frontend/dist` and routes `/api/*` requests to `api/index.py`. Replan preview tokens are stored in `replan_previews` (migration `002_add_replan_previews`) so previews survive serverless cold starts.

---

## Known Limitations

- **Guest Count Validation:** Changes to guest count can be previewed and applied, but PlanForge does not currently validate guest headcounts against physical venue capacity or per-plate catering constraints.
- **Manual Vendor Tracking:** The Vendors view is an organizer-maintained checklist; automated vendor discovery, live pricing quotes, and online vendor payments are not implemented.
- **Unverified AI Estimates:** Model-generated budget breakdowns and vendor category notes are starting estimates only, not verified real-world quotes.
- **Serverless SQLite Fallback:** Running the Vercel serverless configuration without an external PostgreSQL `DATABASE_URL` falls back to `/tmp/orchestrix.db`, which is ephemeral across serverless instances.
- **No Password Reset Flow Yet:** Auth supports registration, login, logout, and `/me`; email-based password reset is not yet implemented.

---

## Future Improvements

- Email-based password reset (`forgot-password` and expiring single-use reset tokens)
- Per-guest catering and venue capacity checks inside PlanForge
- Exportable event summaries (CSV / PDF budget and timeline packs)
- Live backend/database quote attachments on vendor records

---

## Contributors & Acknowledgements

- **Creator & Maintainer:** [@saurabhkun](https://github.com/saurabhkun)
- **Built With:** React, FastAPI, SQLAlchemy, Alembic, Google OR-Tools, Groq, Tailwind CSS, and Recharts.
