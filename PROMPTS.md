# Orchestrix AI — Build and Runtime Prompts

## 1. Tools Used and Roles

- **Antigravity (Google Deepmind agentic IDE):** Implemented and verified the FastAPI backend, three-agent orchestrator, PlanForge constraint engines, frontend integrations, and automated test suites.
- **Claude:** Provided UI direction, the anti-slop visual avoid-list, and step-by-step frontend redesign prompts.
- **Groq Python SDK (runtime LLM):** Runs the sequential three-agent synthesis (`Mastermind`, `Workhorse`, `Devil's Advocate`) and natural-language replan parsing when `GROQ_API_KEY` is configured, falling back to deterministic templates when absent or unavailable.
- **Google Gemini Live API & `gemini-2.5-flash-image` (runtime, optional):** Powers bidirectional WebSocket audio planning (`/api/v1/planner/live-token`) and Creative Studio visual previews (`/api/v1/creative/visual-preview`) when `GEMINI_API_KEY` is configured.
- **Maintainers:** [@saurabhkun](https://github.com/saurabhkun) and [@samruddhi-space](https://github.com/samruddhi-space).

---

## 2. Runtime Prompts

All runtime prompts live in `backend/app/services/agent_orchestrator.py` and `backend/app/services/groq_service.py` (`replan_service.py` delegates to `run_three_agent_replan` in `agent_orchestrator.py` and then validates with `PlanForgeValidator`).

### 2.1 Mastermind — Initial Planning (`_llm_mastermind`, `agent_orchestrator.py`)

- **Receives:** `today`, `event_name`, `event_type`, `event_date`, `location`, `guest_count`, `total_budget`, `description`, `preferences`, and `mandatory_expenses`.
- **System prompt:**
  ```text
  You are MASTERMIND (Agent 1: Event Strategist) in Orchestrix AI. Understand the organizer's requirements, design a cohesive event strategy, and identify critical requirements the user may have overlooked (permits, power backup, dietary needs, contingency, accessibility, weather backup). Respond ONLY with valid JSON.
  ```
- **User prompt:**
  ```text
  Analyze this event request and produce a strategic blueprint:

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
  {
    "theme": "string",
    "description": "2-3 sentence strategic overview",
    "event_pillars": ["3-5 core strategic pillars"],
    "missed_requirements": ["3-6 important overlooked requirements specific to this event/location/guest count"],
    "recommended_categories": ["6-9 budget category names including Contingency Reserve"],
    "key_milestones": ["3-5 major milestones"],
    "strategy_notes": "brief strategic guidance"
  }
  ```
- **Deterministic validator:** Passed to Workhorse and Devil's Advocate; `MastermindStrategy` Pydantic validation enforces all required fields.

### 2.2 Workhorse — Initial Planning (`_llm_workhorse`, `agent_orchestrator.py`)

- **Receives:** Event parameters, `mandatory_expenses`, `MastermindStrategy` JSON, and optional `revision_context` (previous plan, critical issues, recommendations, deterministic violations).
- **System prompt:**
  ```text
  You are WORKHORSE (Agent 2: Execution Planner) in Orchestrix AI. Convert the event strategy into a concrete execution plan with INR budget allocations, actionable tasks with prerequisite dependency indices, staggered deadlines before the event date, and unconfirmed vendor resource categories. Never invent real vendor names or confirmed prices. Respond ONLY with valid JSON.
  ```
- **User prompt (abbreviated schema fields shown verbatim):**
  ```text
  Build the actionable execution plan:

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

  Strict Rules:
  - Sum of budget_categories[].allocated_amount MUST be <= {total_budget}.
  - Include a Contingency / Reserve category (5-10% if feasible).
  - Include 6-10 tasks ordered chronologically with valid acyclic depends_on_indices.
  - Every user-specified mandatory expense must appear in budget_categories with is_mandatory=true and is_fixed=true.
  - Do not fabricate confirmed vendor availability or real quotes.
  ```
- **Deterministic validator:** `_sanitize_execution_plan` clamps dates, then `PlanForge` runs `BudgetConstraintEngine` (Google OR-Tools `CP-SAT` verifying `total_budget`, `is_mandatory`, and `is_fixed`) and `SchedulingConstraintEngine` (Kahn topological sort checking cycles and `impossible_deadlines`).

### 2.3 Devil's Advocate — Initial Planning (`_llm_devils_advocate`, `agent_orchestrator.py`)

- **Receives:** Event parameters, `strategy.missed_requirements`, authoritative `deterministic_issues` and `deterministic_risks` from PlanForge, `plan` JSON, and `round_num`.
- **System prompt:**
  ```text
  You are DEVIL'S ADVOCATE (Agent 3: Critical Reviewer) in Orchestrix AI. Independently critique the proposed event plan. DO NOT rubber-stamp or approve plans blindly. Hunt for budget overruns, underestimated per-guest costs, missing mandatory items, unrealistic deadlines, missing dependencies, vendor bottlenecks, and guest-count/location risks. Respond ONLY with valid JSON.
  ```
- **Deterministic validator:** Outputs `DevilsAdvocateReview` (`verdict`, `critical_issues`, `risks`, `recommendations`, `requires_revision`). If `requires_revision` is true (up to `MAX_REVISION_ATTEMPTS = 2`), Workhorse revises and PlanForge re-validates before Devil's Advocate re-audits.

### 2.4 Replan Prompts (`agent_orchestrator.py` & `groq_service.py`)

- **Replan Parser (`_call_groq_replan`, `groq_service.py`):**
  - System: `You are an event planning assistant. Respond ONLY with a single valid JSON object — no markdown, no explanation.`
  - Extracts `new_budget`, `new_date`, `new_guest_count`, and summary from natural language (with regex fallback when Groq is unavailable).
- **Replan Mastermind (`_llm_replan_mastermind`):**
  - System: `You are Mastermind, an expert event replanning strategist. Output valid JSON only.`
  - Receives original vs. revised budget/date/guests, `COMMITTED SPEND FLOOR` (`actual_expenses + vendor_commitments`), and existing category flags (`is_mandatory`, `is_fixed`).
- **Replan Workhorse (`_llm_replan_workhorse`):**
  - System: `You are Workhorse, an execution planner. Output valid JSON only.`
  - Strict rule: never alter `is_mandatory=true` or `is_fixed=true` categories; adjust only flexible categories.
- **Replan Devil's Advocate (`_llm_replan_devils_advocate`):**
  - System: `You are Devil's Advocate, an uncompromising event plan auditor. Output valid JSON only.`
  - Authoritative rule: if `DETERMINISTIC ENGINE ISSUES` is non-empty, `requires_revision` must be `true` and verdict cannot be `"approved"`.
- **Deterministic validator (`replan_service.py`):** `PlanForgeValidator` checks whether the revised budget covers `actual_expenses + booked/confirmed vendor_commitments` and whether task schedules remain feasible. `POST /replan/preview` never writes to the database; `POST /replan/accept` re-runs validation and blocks infeasible proposals.

---

## 3. Build Prompts (In Chronological Order)

Note: Early session prompts that were truncated in the conversation summary are marked `[truncated in session log]` or `not recorded` instead of being guessed.

### Prompt 1–2: Initial Workspace & Full-Stack Setup
- **Prompt text:** `/teamwork` followed by `frontend + backend + database (supabase) animations and all` (full prompt text: `not recorded`).
- **Produced:** Multi-agent project scaffolding across FastAPI backend and React/Vite frontend.

### Prompt 3–7: Read-Only Frontend Audit & ContainerScroll Evaluation
- **Prompt text:** `# Orchestrix AI — Complete Frontend Audit (READ ONLY) ...` and `ContainerScroll` evaluation prompts (`[truncated in session log]`).
- **Produced:** Read-only architecture audit and evaluation of where scroll animations fit without breaking SaaS usability.

### Prompt 8–11: Multi-Page Routing & Browser QA
- **Prompt text:** `Act as a senior React architect and frontend engineer. I have reviewed the current Orchestrix AI frontend. The problem is that the entire application currently feels like one long page when scrolling. I want to transform it into a proper multi-page SaaS application with separate routes. ...` (`[truncated in session log]`).
- **Produced:** Split public landing (`/`) and auth routes (`/login`, `/signup`) from authenticated workspace routes (`/dashboard`, `/events`, `/planner`, `/workspace`, `/budget`, `/timeline`, `/vendors`, `/settings`, `/tasks`, `*`).
- **What needed fixing:** Browser QA could not run via Chrome remote debugging (`DevToolsActivePort` missing) or Playwright (not installed), so verification fell back to Vite/TypeScript builds and source checks.

### Prompt 12–21: Six-Scene Landing Page & Visual Refinement
- **Prompt text:** `Redesign the existing Orchestrix landing page ...` and `Fix the Vite OXC parse error in frontend/src/pages/LandingPage.tsx ...` and `PlanForge budget revision: Original Plan (v1): ₹5,00,000. Revised Preview (v2): ₹4,00,000. ...` (`[truncated in session log]`).
- **Produced:** Six-scene landing components (`SceneAgentTrio`, `SceneMastermind`, `SceneWorkhorse`, `SceneDevilsAdvocate`, `ScenePlanForge`, `SceneCallToAction`).
- **What was wrong / follow-up:** OXC parse error on `LandingPage.tsx` line 90, unused `ArrowRight` import in `ScenePlanForge.tsx`, and inconsistent ₹5,00,000 vs ₹4,00,000 numbers in PlanForge preview — fixed via targeted follow-up prompts.

### Prompt 22–23: Pixel-Beige Design Direction
- **Prompt text (recorded excerpt):**
  ```text
  Redesign the visual style of my Orchestrix landing page. Screenshot 1 is the current page. Screenshot 2 (SortedWebs) is loose inspiration for its cream background, oversized type and confident spacing. Do not copy it.
  First inspect the codebase (React version, Tailwind version, existing components) and give me a short plan before editing. Don't change routing, auth or backend logic.
  THEME: beige, Gen Z, pixel-retro, like a playful planning game, but still a usable product.
  COLOURS (define as tokens, remove all the dark green)
  - Background #F3E9D7
  - Cards #FBF5E9
  - Text and borders #1F1A17
  - Primary accent #FF6B35
  - Secondary #B8A1FF
  - Success #A8D5A2
  - Risk #D93A2B
  Use dark text on orange, lilac and green.
  FONTS (remove the current serif and italic)
  - Headings: Pixelify Sans
  - Body: Space Grotesk
  - Small labels and numbers: Space Mono
  Never use the pixel font for paragraphs.
  [truncated in session log]
  ```
- **Produced:** Retro pixel-beige token system (`#F3E9D7`, `#FBF5E9`, `#1F1A17`, `#FF6B35`, `#B8A1FF`, `#A8D5A2`, `#D93A2B`), Google Fonts setup, and `8bit` UI primitives.

### Prompt 24: App-Wide Design System Prompt
- **Prompt text (recorded excerpt):**
  ```text
  The redesigned landing page (/) is the visual reference. Apply the same design system to every other route: /login, /signup, /dashboard, /events, /planner, /workspace, /budget, /timeline, /tasks, /vendors, /settings and the 404 page.
  ...
  APP PAGES ARE TOOLS
  Keep them calmer than the landing page. Pixel font only for page titles and small accents. Body text, forms and tables use Space Grotesk, numbers use Space Mono. Prioritise readability and fast actions over decoration.
  ...
  AVOID (looks AI generated)
  Purple/blue gradients, gradient words, serif italic accents, dark neon, [truncated in session log]
  ```
- **Produced:** Shared app shell (`Sidebar`, `Topbar`, `PageHeader`, `StateNotice`, `ToastContext`) and uniform retro tokens across app routes.

### Prompt 27–37: Step-by-Step Frontend Redesign (Steps 1–4)
- **Step 1 (Auth & Width):**
  ```text
  STEP 1: Auth and width
  - Restyle AuthFormCard.tsx, Login.tsx and Signup.tsx. Headline on the left, form on the right, stacked on mobile. Add a show-password button and proper input labels.
  - SHARED_CONTAINER_CLASS: max width 1720px, side padding 24px on desktop and 20px on mobile.
  - App pages: max width 1600px.
  - Replace the old green favicon with the pixel brand mark.
  ```
- **Step 2 (Dashboard):**
  ```text
  STEP 2: Dashboard
  - Order: overdue or upcoming deadlines and top risks, then budget, tasks, vendors. Shrink the calendar and event image.
  - Show each risk once (the same risk currently appears twice).
  - Replace "Let's make your event extraordinary" with the event name and date. Remove the "Plan smarter with AI" card.
  ```
- **Step 3 (Event Creation & Workspace):**
  ```text
  Step 2 approved. Commit and push it to main, then do Step 3: event creation and Workspace (EventPlannerFlow.tsx, Planner.tsx, AIWorkspace.tsx, AgentWorkflowPanel.tsx). This matters most for the demo.
  - Event form: group the fields logically, validate inline, and keep the user's input if generation fails.
  - While generating, show one honest working state. No fake per-agent progress or percentages.
  - Result: show Mastermind, Workhorse and Devil's Advocate as a handoff using the real agent trace, not three identical cards.
  - Lead with the verdict and highest-severity risks, then budget, tasks and vendors. Long detail can collapse.
  - Say clearly when the deterministic fallback was used, and keep the "estimates are unverified" notice.
  - Handle errors, timeouts and a slow backend with a retry option. Block double submits.
  - Replanning preview must show before and after, and change nothing until accepted.
  - Don't change API contracts or backend logic.
  Use the existing 8bit and app components. Avoid gradients, glassmorphism, rounded cards, soft shadows, icon tiles, nested cards, pill badges above headings, emoji, em dashes, buzzwords, button arrows, fake data and decorative animation.
  Test one real AI generation and one fallback at 1536px and 390px. List what changed, then stop.
  ```
- **Step 4 (Settings, Budget, Vendors):**
  ```text
  Step 3 approved. Commit and push it to main.
  Then do Step 4: Settings, Budget and Vendors.
  - Settings: rename to "Event Settings". Remove the System Diagnostic panel (it hardcodes "SQLite"). Under the form, say plainly that saving updates event details but does not re-plan budgets or task dates, and link to Workspace for re-planning. Rename "AI Planning Constraints & Preferences" to "Planning notes". Show clear save, error and unsaved-changes states.
  - Budget: summary first (ceiling, allocated, spent, remaining), then a category table that works on mobile. Show over-budget and unallocated amounts clearly. Charts need a text alternative.
  - Vendors: a comparable table with category, cost, status and contact, plus add, edit and delete states.
  - Handle loading, error and empty states. Don't change APIs or backend.
  ```
- **What was wrong / follow-up:** Caught and removed the hardcoded `"SQLite"` System Diagnostic panel in Settings, removed duplicate risk rendering on Dashboard, and later fixed an omission where event `preferences` were dropped from event summary responses (`fix(events): preserve planning preferences in event responses`).

### Prompt 43–69: Google Places Vendors, Password Reset, Conversational Gemini Live Voice & Reliability Fixes
- **Prompt summaries (recorded):**
  - Google Places (New) vendor search (`POST /api/vendors/search`) and lazy Place Details (`GET /api/vendors/places/{place_id}`) for phone numbers and websites.
  - Brevo HTTPS password reset (`/forgot-password`, `/reset-password`, single-use 15-min JWT signed with `JWT_SECRET_KEY + user.hashed_password`).
  - Conversational Event Planning + Gemini Live WebSocket voice (`POST /api/v1/planner/live-token`).
  - Follow-up fix prompt (`Fix only the three defects identified in the latest Orchestrix audit`): fixed `onerror`/`onclose` WebSocket race in `useGeminiLiveVoice.ts`, fractional downsampling drift in `pcm-processor.js`, and `update_event_brief` tool argument sanitization.
  - Follow-up fix prompt (`fix: improve vendor contacts, Groq reliability and voice latency`): added Groq fallback model list (`llama-3.3-70b-versatile`, `openai/gpt-oss-120b`, etc.) when primary model fails.

### Prompt 70–75: Event-Day Assistant, Creative Studio Canva Editor, AI Vendor Discovery, Customer Experience
- **Prompt summaries (recorded):**
  - Event-Day Assistant (`/event-day` command center, hourly run-of-show, conflict detection, contingency plans, AI assistant).
  - Creative Studio + Canva-like Editor (`CanvaStudioEditor.tsx`, `canvasExporter.ts`, `editorTypes.ts`, `Noto Sans Devanagari` fonts, PNG/JPG/PDF export).
  - AI Vendor Discovery (`POST /api/vendors/discover` NL extraction + relevance ranking) and Customer Experience (`/community` gallery, reviews, stories, support, admin moderation).
- **What was wrong / follow-up:** QA pass on Creative Studio found and fixed 6 bugs: `handleUploadImage` overwriting `uploads` with stale closure state, missing `disabled={selectedElement.locked}` guards on Properties inputs, inline text edits bypassing Undo history, 390px initial zoom overflow, `object-cover` aspect mismatch in exported PNG/JPG/PDF, and stale `savedDesigns` after debounced autosave.

### Prompt 76–81: Deployment Verification, Evaluator Quick Login, README & PROMPTS.md
- **Prompt summaries (recorded):**
  - Investigated backend 404 during deployment check: found URL typo (`orchestritz-api-5wfl.onrender.com` vs `orchestrix-api-5wfl.onrender.com`), verified `/api/health` (`200`) and `/api/v1/creative/designs` (`401`).
  - `1.create a quick login id pass for the evaluators and make it there like one click login` -> added `POST /api/v1/auth/demo-login` and `Evaluator Quick Access` on `/login`.
  - `Rewrite README.md so a hackathon judge understands the project in 30 seconds and can verify every claim.` -> rewrote `README.md`.
  - `Create PROMPTS.md at the repo root documenting how Orchestrix was built with AI.` -> produced this file.

---

## 4. What the Prompts Achieved

- **Separated Marketing from SaaS Tools:** Replaced a single-scroll page with distinct public routes (`/`, `/login`, `/signup`, `/forgot-password`, `/reset-password`) and authenticated workspace routes (`/dashboard`, `/events`, `/planner`, `/workspace`, `/budget`, `/timeline`, `/tasks`, `/vendors`, `/event-day`, `/creative`, `/community`, `/settings`).
- **Removed Misleading UI & Hardcoded Statuses:**
  - Removed the Settings System Diagnostic panel that hardcoded `"SQLite"` regardless of database backend.
  - Deduplicated identical risk cards on the Dashboard.
  - Fixed PlanForge `v1` vs `v2` budget totals on the landing page so variable and mandatory figures sum accurately.
  - Added explicit `is_ai_generated: false` fallback banners and `"unverified estimates"` notices instead of implying LLM outputs are verified quotes.
- **Caught Real Client & Persistence Bugs:**
  - Fixed `preferences` omission in event summary serialization (`event_service.py`).
  - Fixed `useGeminiLiveVoice.ts` WebSocket error-state race and `pcm-processor.js` resampling drift.
  - Fixed 6 Creative Studio editor bugs (upload state loss, locked property edits, inline text undo, mobile auto-fit zoom, `object-cover` canvas export, and autosave list sync).
- **Corrected Deployment Verification False Alarm:** Caught the `orchestritz` vs `orchestrix` hostname typo before changing working backend routes.

---

## 5. Three Reusable Prompting Patterns That Worked

1. **Stop After Each Step:**
   Breaking the redesign into `Step 1` -> `Step 2` -> `Step 3` -> `Step 4` with an explicit *"List what changed, then stop"* gate prevented runaway multi-file rewrites and made regressions easy to isolate and fix before moving on.
2. **Explicit Truthfulness Rules:**
   Rules like *"Do not invent capabilities"*, *"Only show fields and actions the code actually supports"*, *"Say clearly when the deterministic fallback was used"*, and *"Never claim a test passed unless executed"* prevented fabricated UI badges, fake per-agent progress bars, and unverified deployment claims.
3. **Concrete Visual Avoid-List:**
   Listing specific anti-patterns to ban (*"Avoid gradients, glassmorphism, rounded cards, soft shadows, icon tiles, nested cards, pill badges above headings, emoji, em dashes, buzzwords, button arrows, fake data and decorative animation"*) kept the UI consistent with the pixel-beige design system across 15+ pages.
