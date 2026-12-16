<div align="center">

<img src="frontend/public/favicon.svg" alt="Orchestrix AI" width="72" height="72" />

# Orchestrix AI

**Plan better events. Let specialized AI agents handle the complexity.**

A multi-agent event planning workspace that combines conversational and voice planning, deterministic constraint validation, real-world vendor discovery, budget and timeline execution, and a Creative Studio in one pixel-retro interface.

[Live App](https://frontend-chi-pied-48.vercel.app) · [API Health](https://orchestrix-api-5wfl.onrender.com/api/health) · [Demo Video](https://youtu.be/RMrw6_axggM) · [GitHub](https://github.com/saurabhkun/Orchestrix)

![React 19](https://img.shields.io/badge/React-19-1F1A17?style=flat-square&logo=react&logoColor=FF6B35)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-1F1A17?style=flat-square&logo=fastapi&logoColor=A8D5A2)
![Groq](https://img.shields.io/badge/Agents-Groq_LLM-1F1A17?style=flat-square&color=FF6B35)
![Gemini Live](https://img.shields.io/badge/Voice-Gemini_Live-1F1A17?style=flat-square&color=B8A1FF)
![OR-Tools](https://img.shields.io/badge/Validation-OR--Tools_CP--SAT-1F1A17?style=flat-square&color=A8D5A2)

<br />

<img src="docs/screenshots/landing_page.jpg" alt="Orchestrix AI Landing Page and Interactive Sample" width="100%" />

</div>

---

## Why Orchestrix

Event planning breaks down because strategy, budgets, task dependencies, vendor sourcing, and creative assets live in disconnected spreadsheets and chat threads. Generic AI chat can draft a checklist, but it routinely invents impossible timelines, exceeds budgets without noticing, and leaves the user to rebuild everything manually.

Orchestrix solves this by separating **creative reasoning** from **deterministic math**. Three specialized AI agents collaborate to draft strategy, execution schedules, and risk audits, and every plan is checked by **PlanForge**, a deterministic solver built with Google OR-Tools and dependency graph validation. Everything persists in one workspace from the first conversation through event-day execution.

---

## Visual Product Journey

### 1. Conversational, Voice, Classic AI, and Manual Planning
Talk naturally in English, Hindi, Marathi, or Hinglish using real-time **Gemini Live** bidirectional audio, chat in text mode, use the structured AI form, or build a deterministic baseline manually. A live event brief updates beside the conversation as requirements are extracted.

<img src="docs/screenshots/event-planner.jpg" alt="Orchestrix Event Planner with Conversational, Voice, Classic AI, and Manual Modes" width="100%" />

### 2. Three-Agent Collaboration Trace
Watch the full handoff in real time: **Mastermind** sets the strategic direction, **Workhorse** builds the budget and dependency-linked tasks, and **Devil's Advocate** audits the draft for blind spots and financial exposure.

<img src="docs/screenshots/agent-handoff-trace.png" alt="Three-Agent Handoff Trace showing Mastermind, Workhorse, and Devil's Advocate" width="100%" />

### 3. Execution Workspace: Budget, Tasks, and Vendors
Track ceiling, allocated, spent, and remaining funds across categories, manage priority and status-filtered tasks, and discover real nearby businesses via **Google Places API (New)** with lazy Place Details for phone numbers and websites.

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/budget-management.png" alt="Budget Allocation and Category Table" width="100%" />
      <p align="center"><sub><b>Budget Command</b>: Ceiling, allocation, and category spend tracking</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/task-checklist.png" alt="Task Checklist and Dependencies" width="100%" />
      <p align="center"><sub><b>Task Execution</b>: Status, priority, and deadline management</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/vendor-directory.png" alt="Vendor Directory and Google Places Discovery" width="100%" />
      <p align="center"><sub><b>Vendor Marketplace</b>: Saved vendor checklist and Google Places lookup</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/showcase.png" alt="Showcase Gallery and Support Center" width="100%" />
      <p align="center"><sub><b>Showcase & Support</b>: Event inspiration, before/after views, and support tickets</sub></p>
    </td>
  </tr>
</table>

### 4. Creative Studio: Canvas Editor and AI Visual Concepts
Design invitations and posters in a three-pane Canva-style editor (with 6 built-in templates including Marathi and Hindi Devanagari wedding invites, layer ordering, snap guides, and PNG/JPG/PDF export), or generate AI theme directions and stage/decor visual previews powered by **Cloudflare Workers AI (FLUX.1 schnell)** with Gemini fallback.

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/creative-studio.png" alt="Creative Studio Canvas Editor" width="100%" />
      <p align="center"><sub><b>Invitation & Poster Canvas</b>: Layers, fonts, shapes, and multi-format export</sub></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/1.png" alt="Creative Studio AI Visual Concepts" width="100%" />
      <p align="center"><sub><b>AI Visual Concepts</b>: App-drawn titles over generated stage concepts</sub></p>
    </td>
  </tr>
</table>

---

## How the Three Agents Work

Every AI-generated plan runs through a structured three-stage pipeline before it is saved or applied:

```mermaid
flowchart LR
    U["User Input<br/>(Voice, Chat, or Form)"] --> M["1. Mastermind<br/>Strategic framing & pillars"]
    M --> W["2. Workhorse<br/>Budget, tasks & dependencies"]
    W --> D["3. Devil's Advocate<br/>Risks, delays & hidden costs"]
    D --> PF["PlanForge Validator<br/>OR-Tools CP-SAT + DAG check"]
    PF -->|Feasible| S["Persist Event & Version History"]
    PF -->|Infeasible| R["Return Errors & Block Invalid Replan"]
    U -.->|Groq unavailable| FB["Deterministic Fallback Planner"]
    FB --> PF
```

1. **Mastermind** (Strategy): Frames event pillars, tone, critical milestones, and high-level trade-offs tailored to event type, location, guest count, and budget.
2. **Workhorse** (Execution): Translates strategy into concrete budget categories, cost ceilings, and tasks with realistic deadlines and task dependencies.
3. **Devil's Advocate** (Risk Audit): Reviews the draft to surface logistical bottlenecks, weather or AV contingencies, and financial exposure before the user commits.
4. **PlanForge** (Deterministic Truth Layer): Runs outside the LLM using **Google OR-Tools** and topological sorting (Kahn's algorithm) to check budget conservation, non-negative costs, acyclic task dependencies, deadline ordering, and financial exposure. If Groq is unreachable, a deterministic fallback produces a valid baseline plan that passes the exact same checks.

---

## Feature Showcase

| Area | Implemented Capabilities |
| :--- | :--- |
| **AI & Hybrid Planning** | Conversational AI planner, Classic AI form, Manual deterministic baseline, and Hybrid editing with live brief extraction (`POST /api/v1/planner/generate`). |
| **Voice Planning** | Real-time bidirectional audio streaming via **Gemini Live** ephemeral tokens (`POST /api/v1/planner/live-token`) with barge-in interruption and English, Hindi, Marathi, and Hinglish support. |
| **AI Workspace & History** | Replan preview showing budget and task diffs before applying changes, feasibility blocking on invalid replans, and version history snapshots. |
| **Execution & Event-Day** | Budget summary and category table, priority/status tasks, interactive timeline, and Event-Day Command Center with hourly run-of-show, overdue alerts, and contingency plans. |
| **Vendor Discovery** | Natural-language and location search powered by **Google Places API (New)** with lazy Place Details lookup for phone numbers and websites, plus event-scoped vendor tracking. |
| **Creative Studio** | Theme & decor generator, moodboards, Canva-style invitation/poster canvas (English, Hindi, Marathi Devanagari), PNG/JPG/PDF export, and optional AI visual previews. |
| **Showcase & Support** | Event gallery, before-and-after transformations, customer stories, reviews, and support ticket tracking (seeded sample showcase items are clearly labeled). |
| **Auth & Evaluator Demo** | JWT authentication, Brevo email password reset, strict per-user data isolation, and a one-click evaluator demo login seeded with 3 sample events. |

For the full route-by-route verification matrix, see [docs/FEATURES.md](docs/FEATURES.md).

---

## Technical Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend (React 19 + Vite + Tailwind CSS v4)"]
        UI["Pixel-Beige UI & Canvas Studio"]
        WS["AudioWorklet + WebSocket Client"]
    end

    subgraph API["Backend (FastAPI + SQLAlchemy)"]
        AUTH["Auth, JWT & Brevo Password Reset"]
        ORCH["3-Agent Orchestrator & Replan Service"]
        PF["PlanForge Solver (OR-Tools + DAG)"]
        VEND["Google Places Service (Lazy Details)"]
        CR["Creative Studio Image Proxy"]
    end

    subgraph External["External Services & Storage"]
        DB[("PostgreSQL / SQLite")]
        GROQ["Groq LLM API"]
        GEM["Google Gemini Live API"]
        CF["Cloudflare Workers AI (FLUX.1 schnell)"]
        GMAP["Google Places API (New)"]
    end

    UI -->|REST JSON| AUTH
    UI -->|REST JSON| ORCH
    UI -->|REST JSON| VEND
    UI -->|REST JSON| CR
    WS -->|Ephemeral Token| ORCH
    WS <-->|Bidirectional Audio| GEM
    ORCH --> GROQ
    ORCH --> PF
    VEND --> GMAP
    CR --> CF
    CR -.->|Fallback| GEM
    AUTH --> DB
    ORCH --> DB
    VEND --> DB
```

---

## Technology Stack

| Layer | Technologies Verified in Repository |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router 7, Recharts 3, Framer Motion, Lucide React |
| **Backend** | Python, FastAPI 0.115, SQLAlchemy 2.0, Alembic 1.14, Pydantic v2, Google OR-Tools 9.12, HTTPX |
| **AI & Voice** | Groq Python SDK (`groq`), Google GenAI SDK (`google-genai` for Gemini Live ephemeral tokens), Cloudflare Workers AI (`@cf/black-forest-labs/flux-1-schnell`) |
| **Maps & Email** | Google Places API (New) Text Search & lazy Place Details, Brevo transactional email API |
| **Database & Hosting** | PostgreSQL (Supabase / Render via `psycopg`) or local SQLite, Vercel (frontend), Render (backend) |

---

## Getting Started

### 1. Clone and configure environment variables

```bash
git clone https://github.com/saurabhkun/Orchestrix.git
cd Orchestrix
cp .env.example backend/.env
```

Never commit real `.env` files. All configuration keys from `.env.example`:

| Variable | Purpose | Required |
| :--- | :--- | :--- |
| `GROQ_API_KEY` | Powers Mastermind, Workhorse, Devil's Advocate, and conversational planning (falls back deterministically if unset) | Recommended |
| `GEMINI_API_KEY` | Mints single-use ephemeral tokens for Gemini Live voice and optional fallback image generation | Optional |
| `GEMINI_LIVE_MODEL` | Gemini Live model identifier | Optional |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID for Workers AI image previews | Optional |
| `CLOUDFLARE_API_TOKEN` | Cloudflare API token for `@cf/black-forest-labs/flux-1-schnell` | Optional |
| `CLOUDFLARE_IMAGE_MODEL` | Override image model ID (defaults to FLUX.1 schnell) | Optional |
| `GOOGLE_MAPS_API_KEY` | Enables real vendor search via Google Places API (New) | Optional |
| `GOOGLE_PLACES_INCLUDE_RATING` | Toggles Enterprise-tier rating/review fields in Places search | Optional |
| `DATABASE_URL` | PostgreSQL connection string (defaults to local SQLite if omitted) | Recommended |
| `JWT_SECRET_KEY` | Signing secret for session and password-reset JWTs | Required in prod |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins | Required in prod |
| `BREVO_API_KEY` | Enables transactional password-reset emails via Brevo | Optional |
| `MAIL_FROM` | Verified sender address for Brevo | Optional |
| `FRONTEND_URL` | Base URL used in password-reset email links | Optional |
| `ADMIN_EMAILS` | Comma-separated admin emails for Showcase & Support moderation | Optional |

### 2. Run the Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate      # Windows (or source .venv/bin/activate on macOS/Linux)
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Run backend tests:

```bash
cd backend
pytest
```

### 3. Run the Frontend

```bash
cd frontend
npm install
npm run dev
```

Build and lint frontend:

```bash
cd frontend
npm run lint
npm run build
```

---

## Project Structure

```text
Orchestrix/
├── api/                  # Vercel serverless entrypoint wrapper
├── backend/
│   ├── app/
│   │   ├── api/          # FastAPI v1 routes (auth, events, planner, workspace, budget, tasks, vendors, event_day, creative, showcase)
│   │   ├── core/         # Settings, security, rate limiting, database engine
│   │   ├── models/       # SQLAlchemy ORM models
│   │   ├── planforge/    # Deterministic OR-Tools & dependency graph validator
│   │   ├── schemas/      # Pydantic request/response schemas
│   │   └── services/     # 3-agent orchestrator, Groq/Gemini/Cloudflare/Google Places services
│   ├── alembic/          # Database migrations
│   └── tests/            # Pytest test suite
├── docs/
│   ├── FEATURES.md       # Detailed feature & verification matrix
│   └── screenshots/      # UI screenshots used in documentation
├── frontend/
│   ├── public/           # Static assets and AudioWorklet PCM processor
│   └── src/
│       ├── components/   # Retro UI primitives, Creative Studio editor, Planner panels
│       ├── hooks/        # Gemini Live voice hook and state helpers
│       ├── pages/        # Route pages (Dashboard, Planner, Workspace, Budget, Tasks, Vendors, EventDay, Creative, Showcase)
│       └── services/     # Typed API client
├── PROMPTS.md            # Runtime and build prompts log
├── render.yaml           # Render backend deployment config
└── vercel.json           # Vercel frontend deployment config
```

---

## Evaluator Demo Walkthrough

Judges can explore the live deployment without creating an account from scratch:

1. Open the [Live App](https://frontend-chi-pied-48.vercel.app) and click **Login** (or visit `/login`).
2. Click the **Quick Evaluator Login** button on the sign-in screen to authenticate into the pre-seeded evaluator workspace (no password typing required).
3. Browse the **3 preloaded sample events** (`TechNova 2027`, `Aarav & Ananya Wedding`, and `Riya's 21st Birthday`) across **Dashboard**, **Budget**, **Tasks**, and **Vendors**.
4. Open **Event Planner** (`/planner`) to test **Conversational AI**, **Start Live Voice**, or **Classic AI** and inspect the **Mastermind -> Workhorse -> Devil's Advocate** handoff trace.
5. Open **AI Workspace** (`/workspace`) to preview a replan diff and see **PlanForge** enforce budget and dependency rules before saving.
6. Open **Creative Studio** (`/creative`) to customize an invitation template or generate an AI visual concept.
7. Open **Event Day** (`/event-day`) to test the hourly run-of-show, live checklist, and contingency assistant.

---

## Known Limitations & Documentation

- **External API keys**: Live Groq inference, Gemini Live voice, Google Places contact lookup, Cloudflare AI image generation, and Brevo email delivery require valid server-side API keys. When Groq is unavailable, Orchestrix uses its deterministic fallback planner and surfaces this transparently in the UI.
- **Vendor pricing & availability**: Google Places returns real business metadata (name, address, coordinates, phone, website when available) rather than live vendor quotes or availability; pricing and booking status are tracked manually per event.
- **Additional docs**: See [PROMPTS.md](PROMPTS.md) for the runtime agent prompts and build prompt log, and [docs/FEATURES.md](docs/FEATURES.md) for the complete feature inventory.

---

## Team & Credits

Built for the hackathon by **TEAM VisionX**:

- **Saurabh** ([@saurabhkun](https://github.com/saurabhkun))
- **Samruddhi** ([@samruddhi-space](https://github.com/samruddhi-space))
