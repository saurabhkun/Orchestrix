<div align="center">
  <h1>Orchestrix AI</h1>
  <p><strong>Three Agents. One Flawless Event.</strong></p>
  <p>
    An intelligent multi-agent event planning platform that plans, budgets, schedules, and reviews events using three specialized AI agents—backed by deterministic constraint checks before any revised plan is applied.
  </p>
  <p>
    <img src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white" alt="React 19">
    <img src="https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
    <img src="https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white" alt="FastAPI">
    <img src="https://img.shields.io/badge/Auth-JWT%20%26%20Bcrypt-009688" alt="Auth with JWT and Bcrypt">
    <img src="https://img.shields.io/badge/Validation-Deterministic%20Constraints-164B3D" alt="Deterministic Constraints">
    <img src="https://img.shields.io/badge/AI-Groq-F55036?logo=groq&logoColor=white" alt="Groq">
    <img src="https://img.shields.io/badge/Database-PostgreSQL%20%2F%20SQLite-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL and SQLite">
  </p>
</div>

## Product preview

The interface uses an understated cream, forest-green, and mint palette. These screenshots show the workspace interface.

<p align="center">
  <img src="docs/images/landing.png" alt="Orchestrix AI landing page workspace preview" width="100%">
</p>
<p align="center"><em>Landing page · Orchestrix AI event-planning workspace</em></p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/dashboard.png" alt="Orchestrix AI dashboard with event overview, calendar, budget and upcoming tasks" width="100%">
      <br><strong>Dashboard</strong>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/timeline.png" alt="Orchestrix AI Timeline showing task execution sequence and milestone" width="100%">
      <br><strong>Timeline &amp; milestones</strong>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/budget.png" alt="Orchestrix AI Budget page with allocations, expense tracker and budget distribution" width="100%">
      <br><strong>Budget management</strong>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/vendors.png" alt="Orchestrix AI Vendor Checklist with booking statuses" width="100%">
      <br><strong>Vendor checklist</strong>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/images/ai-workspace.png" alt="Orchestrix AI Workspace for entering a natural-language event replan request" width="100%">
</p>
<p align="center"><em>AI Workspace · preview a proposed revision before deciding whether to apply it</em></p>

The **My Events** and **Tasks** pages are implemented, but screenshots for those pages were not supplied and are not represented here.

## Why Orchestrix AI?

Planning an event means coordinating dates, people, tasks, costs, and vendors—often across separate tools. **Orchestrix AI** brings those records into one event workspace. It helps organizers track what is planned and committed, while its internal constraint-validation engine (`app/planforge`) checks budget and schedule constraints instead of leaving feasibility entirely to a language model.

## What is implemented

- **User authentication & session management** — self-service user signup, login, and logout powered by FastAPI, PyJWT, and bcrypt password hashing. Supports HttpOnly/SameSite cookies with an in-memory Bearer token fallback; the `Secure` cookie flag is configurable and enabled for the configured HTTPS deployment.
- **Multi-user event isolation** — backend ownership checks restrict authenticated organizers to their own events and event-related tasks, budgets, expenses, vendors, and replan proposals. Unauthenticated requests return `401 Unauthorized`; inaccessible events return `404 Not Found`, avoiding disclosure of whether a foreign event exists.
- **Event creation and management** — create, view, update, and delete events; capture event details and generate a proposed baseline plan. Groq-powered generation is optional; a deterministic template fallback is available without it.
- **Dashboard and My Events** — review event information and navigate between events and planning areas.
- **Task management** — create and update tasks, including status, duration, deadlines, priorities, milestones, assignees, and dependencies.
- **Timeline** — inspect task ordering, milestone status, dependencies, and schedule conflicts.
- **Budget management** — manage budget categories and line-item expenses, including estimated and actual costs and payment status.
- **Vendor checklist** — manually track vendor details, estimated costs, and booking status. This is an organizer-maintained checklist, not a vendor marketplace or matching system.
- **AI-assisted replanning** — request proposed budget, date, or guest-count changes in natural language; review a preview and feasibility details; then accept or reject.
- **Plan history** — accepted revisions are saved as plan versions with feasibility details and a change summary.
- **Constraint-aware acceptance** — infeasible previews are blocked, mandatory budget items are preserved during replanning, and the backend acceptance endpoint independently rechecks existing financial exposure before applying a revision.

## Authentication and user isolation

Orchestrix AI implements user authentication and backend event-ownership checks:

### Architecture & Security Flow

- **Registration (`POST /api/v1/auth/register`)**: Validates and normalizes the email format, requires a name field, enforces unique accounts, and hashes passwords with `bcrypt` before persisting them.
- **Authentication (`POST /api/v1/auth/login`)**: Verifies credentials against the stored bcrypt password hash and issues a signed JSON Web Token (JWT) using `PyJWT` with the HS256 signing algorithm. The token is returned in the response payload and set in an `HttpOnly` cookie. `SameSite` and `Secure` behavior are configurable; the deployment configuration enables `Secure` for HTTPS and uses `SameSite=None` for the cross-site frontend/backend setup.
- **Session Verification & Logout (`GET /api/v1/auth/me`, `POST /api/v1/auth/logout`)**: Validates active tokens, exposes the authenticated organizer's profile, and flushes session cookies upon sign-out.
- **Dual Credential Resolution**: The backend accepts an `access_token` cookie or an `Authorization: Bearer <token>` header.

### Ownership Enforcement & Data Isolation

- **Route Guarding**: All event-management endpoints require an authenticated user via FastAPI's `current_user: User = Depends(get_current_user)` dependency.
- **Sub-resource Ownership Checks**: Event-related endpoints verify event ownership before reading or changing that event's tasks, budget, expenses, vendors, timeline dependencies, or replan proposals.
- **Non-disclosing Event Responses**: Requests for inaccessible events return `404 Not Found` rather than identifying whether an event belongs to another account.
- **Legacy Record Handling**: Events without an owner are excluded from authenticated event listings and cannot be accessed through owner-checked event endpoints.
- **Client Route Protection**: The landing page remains publicly accessible. Workspace routes (`/events`, `/dashboard`, `/budget`, `/timeline`, `/tasks`, `/vendors`, `/ai-workspace`, `/settings`) are wrapped in `ProtectedRoute`, automatically prompting unauthenticated visitors to sign in or create an account via the modal dialog.

### PostgreSQL Schema & Alembic Migrations

- **Baseline Schema (`000_initial_schema`)**: Idempotently creates the core tables (`events`, `budget_categories`, `expenses`, `tasks`, `task_dependencies`, `vendors`, `plan_versions`, `activity_records`) and PostgreSQL enum types on fresh databases.
- **`users` Table & `events.user_id` (`001_users_and_ownership`)**: Creates `users` (`id`, unique `email`, `name`, `hashed_password`, timestamps) and binds each event to its owner (`FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE`) with an indexed `user_id` column.
- **Repeatable Migrations**: Managed via **Alembic** (`backend/alembic/versions/`). Supports fresh PostgreSQL databases, legacy schemas, and SQLite local development/test runs.

## Deterministic constraint validation (internal `planforge` engine)

Orchestrix AI uses an internal Python constraint-validation module (`backend/app/planforge/`). Groq can interpret a planning request and return a structured proposal; the validation engine evaluates applicable budget and schedule conditions before that proposal is presented for acceptance.

### Implemented checks

| Area | What is checked |
| --- | --- |
| Budget allocations | Allocations are evaluated against the total budget. Mandatory and fixed items are preserved; variable allocations are scaled within the available amount. Infeasible mandatory/fixed requirements report a shortfall. |
| Task scheduling | Task dependencies are ordered topologically. Circular dependencies, impossible task deadlines, and tasks that finish after the event date are reported as schedule conflicts (including on initial event creation). |
| Existing financial exposure during replanning | The proposed budget must cover paid expenses and estimated costs for vendors in `booked` or `confirmed` status. Other vendor statuses, including `cancelled`, are excluded from active commitments. |
| Revision acceptance | A preview marked infeasible cannot be accepted. Acceptance checks financial exposure again on the backend; event data is only updated for an accepted revision. |

**Guest-count limitation:** guest count can be included in a revision preview and applied when accepted, but Orchestrix AI does not currently validate guest count against venue capacity, catering limits, or another guest-count constraint. Passing the implemented checks is not a guarantee that every real-world event requirement is satisfied.

### Replanning workflow

```mermaid
flowchart LR
    request["Organizer request"] --> proposal["Groq proposal or template fallback"]
    proposal --> preview["Revision preview"]
    preview --> plan_checks["Deterministic budget and schedule checks"]
    preview --> finance_check["Paid expenses and active vendor commitments"]
    plan_checks --> feasible{"All checks pass?"}
    finance_check --> feasible
    feasible -->|No| blocked["Show violations and block acceptance"]
    feasible -->|Yes| choice["Organizer reviews the proposal"]
    choice -->|Accept| recheck["Backend rechecks financial exposure"]
    recheck --> saved["Save a new plan version"]
    choice -->|Reject| unchanged["Keep the existing event plan"]
```

## How it works

1. **Sign up or log in** to create an organizer profile.
2. **Create an event** and enter its planning details.
3. **Organize the plan** by managing tasks, dependencies, budget categories, expenses, vendors, and schedule.
4. **Request a revision** in the AI Workspace, such as a budget or date change.
5. **Review the preview** and the deterministic feasibility result.
6. **Accept or reject** the proposal. Infeasible revisions are blocked; accepted revisions are saved as a new plan version.

## System architecture

```mermaid
flowchart LR
    organizer["Organizer"] --> frontend["React, TypeScript, and Vite"]
    frontend -->|"/api/v1 REST API with JWT / Cookies"| backend["FastAPI"]
    backend --> auth["Auth & Ownership Guard (PyJWT + bcrypt)"]
    auth --> services["Application services"]
    services -->|Optional plan generation| groq["Groq or template fallback"]
    groq --> services
    services --> validator["Constraint validator (app/planforge)"]
    validator --> budget["Budget engine"]
    validator --> schedule["Scheduling engine"]
    budget --> validator
    schedule --> validator
    validator -->|Feasibility result| backend
    services --> orm["SQLAlchemy + Alembic"]
    orm --> database["SQLite locally or Neon PostgreSQL"]
```

The frontend interacts with the `/api/v1` API using session cookies and in-memory tokens. FastAPI routes authenticate requests and verify event ownership before delegating to application services and SQLAlchemy models. Deterministic validation runs in the backend (`app/planforge`); Groq is an optional proposal-generation service, not the source of feasibility decisions.

## Technology

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Recharts, Lucide |
| Backend | Python, FastAPI, Pydantic, SQLAlchemy |
| Authentication & Security | PyJWT (HS256 tokens), bcrypt password hashing, HttpOnly/SameSite session cookies, backend ownership verification |
| Planning | Internal `planforge` deterministic validators (proportional budget allocation & dependency/deadline analysis; `ortools` listed in dependencies) |
| Database & Migrations | Neon PostgreSQL (production) through psycopg, SQLite (local development), Alembic schema migrations |
| AI | Groq API using the official Python SDK; deterministic template fallback |
| Testing | Pytest, FastAPI TestClient (93 backend tests) |
| Deployment configuration | Vercel frontend, Render web service, Neon PostgreSQL — configured, requires provider secrets |

## Getting started

### Prerequisites

- Python 3.10 or newer (Python 3.12 recommended for OR-Tools compatibility)
- Node.js 20.19+ or 22.12+ and npm (Vite 8-compatible versions)

### 1. Clone the repository

```bash
git clone https://github.com/saurabhkun/Orchestrix.git
cd Orchestrix
```

### 2. Set up the backend

Create and activate a virtual environment, then install the backend requirements:

```bash
cd backend
python -m venv .venv
```

PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item ..\.env.example .env
```

macOS/Linux:

```bash
source .venv/bin/activate
python -m pip install -r requirements.txt
cp ../.env.example .env
```

Edit `backend/.env` to configure your environment variables:

```dotenv
GROQ_API_KEY=your_groq_api_key_here
DATABASE_URL=sqlite:///./orchestrix.db
CORS_ORIGINS=http://localhost:5173,http://localhost:3000

# Authentication and security configuration
JWT_SECRET_KEY=your_secure_random_jwt_secret_here
JWT_ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=1440
COOKIE_SECURE=false
COOKIE_SAMESITE=lax
```

These values are local-development examples. Do not commit `.env` files, real API keys, JWT secrets, or production database credentials. Deployed environments should use a strong, unique `JWT_SECRET_KEY` rather than the development default.

Apply database migrations:

```bash
alembic upgrade head
```

This applies the Alembic migrations (`000_initial_schema` and `001_users_and_ownership`) to initialize all tables, including `users` and the `events.user_id` foreign key. The backend defaults to SQLite (`backend/orchestrix.db`) when run locally. If `GROQ_API_KEY` is not configured, planning uses the deterministic fallback templates. Never commit `.env` or real credentials.

Start the API from `backend/`:

```bash
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

- API documentation: <http://localhost:8000/api/docs>
- Health check: <http://localhost:8000/api/health>

### 3. Set up the frontend

In a second terminal, from the repository root:

```bash
cd frontend
npm ci
npm run dev
```

Open <http://localhost:5173>. For local development, leave `VITE_API_URL` unset or blank; Vite's existing `/api` proxy targets the local backend. For a separate backend origin, set `VITE_API_URL` to the origin only; the client appends `/api/v1`.

## Testing and reliability

Run the backend automated tests from `backend/`:

```bash
python -m pytest tests/ -q
```

The test suite covers:
- `backend/tests/test_auth.py` — user registration, login, logout, password hashing, unauthenticated 401s, cross-user 404s, and legacy NULL event hiding
- `backend/tests/test_api.py` — authenticated event CRUD, tasks, budget allocations, line-item expenses, vendor checklist, replan constraints, and initial task schedule validation
- `backend/tests/test_planforge.py` — budget constraints, dependency topological sorting, and financial exposure rechecks
- `backend/tests/test_deployment_config.py` — `render.yaml` structure, Alembic migrations, CORS origin normalization, and database URL compatibility

Run the frontend TypeScript check and production bundle from `frontend/`:

```bash
npm run build
```

Event and task API methods use TypeScript request and response types to catch data-shape mismatches during development. Event loading reports failures separately from an empty event list and preserves previously loaded events when a refresh fails for the same signed-in user.

## Deployment configuration

### Option A: Single-click Full-Stack Vercel Deployment (Recommended)

The repository root is pre-configured for full-stack deployment on **Vercel** (React SPA + FastAPI serverless API under `/api/*`):

- [vercel.json](./vercel.json) builds `frontend/dist` and rewrites `/api/:path*` to [api/index.py](./api/index.py) and client-side routes to `/index.html`.
- [requirements.txt](./requirements.txt) provides the serverless Python runtime dependencies at the repository root.
- Pending replan preview tokens are persisted in the database (`replan_previews`) so previews survive serverless cold starts across instances.

Import the repository root in Vercel and configure these environment variables:

- `DATABASE_URL`: PostgreSQL connection string (e.g. Neon or Supabase). PostgreSQL URLs are normalized to use `psycopg` with `pool_pre_ping=True`. *(If omitted on Vercel, SQLite falls back to ephemeral `/tmp/orchestrix.db` storage.)*
- `GROQ_API_KEY`: Your Groq API key (optional; deterministic fallback runs cleanly when unset).
- `JWT_SECRET_KEY`: Strong random signing secret for JWT tokens.
- `VITE_API_URL`: Leave unset (blank) so the frontend talks same-origin to `/api/...`.

Vercel preview and production URLs (`VERCEL_URL`, `VERCEL_BRANCH_URL`, `VERCEL_PROJECT_PRODUCTION_URL`) and `COOKIE_SECURE=true` are applied automatically when running on Vercel.

### Option B: Split Deployment (Vercel Frontend + Render Backend)

Deployment configuration is also provided for splitting the frontend onto Vercel and the FastAPI backend onto a **Render Free Web Service** with **Neon PostgreSQL**:

- `frontend/vercel.json` provides single-page-app route fallback. Configure Vercel with `frontend` as the project root and set `VITE_API_URL` to the Render service origin.
- `render.yaml` defines the backend root, build/start commands (`alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`), free plan, health check (`/api/health`), and environment variables:
  - `PYTHON_VERSION`: Explicitly set to `3.12.8` for OR-Tools compatibility.
  - `DATABASE_URL`: Connection string for the configured PostgreSQL database.
  - `JWT_SECRET_KEY`: JWT signing key generated automatically on Render (`generateValue: true`).
  - `COOKIE_SECURE`: Configured to `"true"` for production HTTPS.
  - `COOKIE_SAMESITE`: Configured to `"none"` to support cross-site session cookies between Vercel and Render.
  - `CORS_ORIGINS`: Allowed frontend origins with credential support.

See [Vercel root configuration](./vercel.json), [Vercel frontend configuration](./frontend/vercel.json), [Render configuration](./render.yaml), and the environment templates [`.env.example`](./.env.example) and [`frontend/.env.example`](./frontend/.env.example).

## Project structure

```text
Orchestrix/
├── api/
│   └── index.py                 # Vercel FastAPI serverless entrypoint
├── backend/
│   ├── alembic/                 # Database migration scripts
│   │   └── versions/            # 000_initial_schema, 001_add_users_and_event_user_id, 002_add_replan_previews
│   ├── app/
│   │   ├── api/                 # Auth, events, budget, tasks, vendors, replanning
│   │   ├── core/                # JWT utilities, bcrypt security, auth dependencies
│   │   ├── models/              # User, Event, Task, Budget, Vendor, Plan
│   │   ├── planforge/           # Internal budget, scheduling, unified validation engine
│   │   ├── schemas/             # User, Event, Task, Budget, Vendor schemas
│   │   ├── services/            # Event, financial, and AI/replan services
│   │   ├── config.py
│   │   ├── database.py
│   │   └── main.py
│   ├── tests/                   # 96 tests (test_agents, test_auth, test_api, test_planforge, etc.)
│   ├── alembic.ini
│   └── requirements.txt
├── docs/
│   └── images/                  # Baseline workspace UI screenshots
├── frontend/
│   ├── src/
│   │   ├── api/                 # API client with credentials & Bearer fallback
│   │   ├── components/          # AuthModal, Topbar, layout components
│   │   ├── context/             # AuthContext, AppContext
│   │   └── pages/               # Landing, dashboard, events, tasks, budget,
│   │                            # timeline, vendors, AI Workspace, settings
│   ├── .env.example
│   └── vercel.json
├── .env.example
├── README.md
└── render.yaml
```

## Limitations and next steps

- Guest-count revisions are supported, but guest counts are not checked against venue capacity or catering constraints.
- Vendor management is a manual checklist; discovery, ranking, booking, and vendor recommendations are not implemented.
- When deployed on Vercel without an external `DATABASE_URL`, SQLite falls back to `/tmp/orchestrix.db` (ephemeral across cold starts); configure Neon or Supabase PostgreSQL for persistent storage.
- Event creation and natural-language replanning both run the three-agent pipeline (`Mastermind` → `Workhorse` → `Devil's Advocate`, max 2 revisions) via Groq with deterministic 3-stage fallback and authoritative PlanForge validation.
- Vercel/Render/Neon deployment is configured but still needs provider setup and credentials.

## Acknowledgements

- Built upon the open-source [Aventra](https://github.com/sruthi-r-22/aventra) event-planning codebase (including its `app/planforge` deterministic constraint-validation module), extended with Orchestrix AI branding, three-agent orchestration, workflow visibility, and validation/migration updates.
- Built with the open-source communities behind React, FastAPI, SQLAlchemy, Alembic, Google OR-Tools, and Groq.
