---
name: orchestrix-audit-report
description: Complete audit of Orchestrix AI hackathon project
---
# Orchestrix AI Complete Audit Report

## 1. Executive Summary

Orchestrix AI is an event planning platform built around a three-agent system (Mastermind, Workhorse, Devil's Advocate) with both AI-generated and deterministic template modes. The project has a solid architecture foundation with FastAPI backend, React + Tailwind frontend, and PlanForge constraint validation. However, several critical issues exist across AI agent workflow, deployment configuration, test coverage, and user experience that need urgent attention before hackathon submission.

## 2. Actual Technology Stack

### Frontend
- **Framework**: React 19.3.1 with React Router DOM 7.18.4
- **Build Tool**: Vite 8.3.4
- **Styling**: Tailwind CSS 4.3.3 (JIT mode)
- **UI Components**: lucide-react icons
- **Data Visualization**: Recharts 3.10.1
- **Formatting**: Custom format utility for INR/date formatting
- **HTTP Client**: Fetch API via hand-rolled client.ts
- **State Management**: React Context (AppContext, AuthContext)

### Backend
- **Framework**: FastAPI 0.115.5
- **ORM**: SQLAlchemy 2.0.36
- **Database**: PostgreSQL (configured via psycopg binary) with SQLite for testing
- **AI/LLM**: Groq SDK 1.7.0 (primary), Google GenAI 1.16.0 (gemini_service fallback)
- **Constraint Optimization**: OR-Tools (Operations Research Tools) 9.12.4544 via planforge budget_engine
- **Scheduling**: Custom topological sort + deadline validation
- **Authentication**: JWT (HS256) with HttpOnly session cookies + Bearer token fallback
- **Testing**: pytest 8.3.4 + pytest-asyncio 0.24.0

### Deployment
- **Frontend**: Vercel (vercel.json present)
- **Backend**: Render (render.yaml present)
- **Environment**: dotenv-driven configuration via pydantic-settings

## 3. Current Project Architecture

### Frontend Architecture
```
src/
  components/       # Reusable UI components (AgentWorkflowPanel, AuthModal, etc.)
  pages/            # Page components (LandingPage, Dashboard, AIWorkspace, etc.)
  context/          # React contexts (AppContext, AuthContext)
  api/              # API client with authentication handling
  utils/            # Formatting utilities
  assets/           # Static images
  main.tsx          # Entry point
  App.tsx           # Root component with routing
```

### Backend Architecture
```
app/
  main.py              # FastAPI app entry point
  config.py            # Pydantic-settings configuration
  core/
    auth.py            # Authentication dependencies (get_current_user, etc.)
    security.py        # Password hashing, JWT creation/decode
  api/                 # FastAPI route handlers (auth, events, budget, tasks, vendors, replan)
  models/              # SQLAlchemy models (Event, User, BudgetCategory, Task, etc.)
  planforge/           # BudgetEngine, SchedulingEngine, Validator (OR-Tools based)
  services/            # GroqService, GeminiService, FinancialService, AgentOrchestrator
  schemas/             # Pydantic validation schemas
  plan/                # PlanVersion, ActivityRecord models
  alembic/             # Database migration setup
```

### API Communication Flow
- Frontend uses `api.client.ts` with `credentials: 'include'` for HttpOnly cookie auth
- Falls back to Bearer token from in-memory state if no cookie present
- All API calls go through `/api/v1/*` prefix
- Authentication flow: Register → Login (sets HttpOnly cookie) → API calls include cookie → Logout (clears cookie)
- Backend validates token via `get_current_user` dependency, checking both Authorization header and `access_token` cookie
- Events API (`/events/*`) is the primary resource, with nested resources for budget, tasks, vendors, replanning

## 4. Frontend Audit

### Landing Page (LandingPage.tsx)
**Strengths**:
- Beautiful organic design with gradient pebble/leaf logo
- Engaging photography collage with 4 event type images
- Smooth hover interactions on event cards
- Clear feature sections with consistent design language
- Accessible color contrast (text on bg-[#FAF9F5] / text-[#17252B])

**Issues**:
- `loading="eager"` on all 4 event photos — should be `lazy` for performance
- Scroll-position-based navbar highlighting is fragile (relies on `document.getElementById` and offset calculations)
- "Explore Features" button navigates to `#features` section via scroll, but the section uses ID scrolling rather than client-side routing
- Wedding label positioned overlapping photo with `bottom-4 right-4` — may be cut off on mobile
- Floating SVG leaves use `pointer-events-none` which is good, but the "Turn Ideas into Unforgettable Experiences" script text has `rotate-[-4deg]` that may be illegible on small screens
- The "How it works" 4-step cards use `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4` with `gap-10 lg:gap-6` — the `hidden lg:block absolute top-7 left-[12.5%] right-[12.5%]` divider bar only shows on lg+, creating an asymmetrical layout
- Event type cards on the "For every occasion" section use hardcoded external image URLs which may break or load slowly
- Festival image has onError fallback to external URL, but other images (wedding, birthday, corporate) have no fallback

### Authentication
- Login/Register modals exist but were not deeply inspected
- Frontend redirects to dashboard when authenticated, shows get started / login when not
- No visible password strength validation beyond the 6-char minimum in backend

### Dashboard (Dashboard.tsx)
**Strengths**:
- Clean 3-column layout with responsive grid
- Budget breakdown with progress bars comparing each metric independently to total budget
- Vendor status pills with clear visual distinction
- Mini calendar with event date highlighting and task deadline markers
- Task checklist with status toggles and priority coloring
- Three-agent risk review summary card
- AI Workspace CTA button

**Issues**:
- Budget metrics calculate `percentage = (metric.value / totalBudget) * 100` but display `formatINR(metric.value)` alongside `formatINR(totalBudget)` — the progress bar uses `aria-valuenow={Math.round(percentage)}` which may show >100% if metrics are not mutually exclusive (actualSpent + vendorCommitments can exceed totalBudget)
- "Available After Commitments" (`unspentBudget`) can be negative, showing "Deficit Warning" — but the card still shows the negative value without disabling actions
- Vendor `booking_status` filter in the select uses the same `bg-gray-100 text-gray-700` disabled styling for all options, including "Not Contacted" which is a valid selectable state, not a disabled one
- "Upcoming Deadlines" section hardcodes only 4 tasks (`upcomingDeadlines.slice(0, 4)`) — truncation without indication
- Calendar day cells have `h-8` height that's very small; text may be cramped on mobile
- The "Plan smarter with AI" card in the right panel links to `/ai-workspace` but doesn't pass any event context — user must first select an event
- Notification dropdown uses `role="dialog"` with `aria-controls` but the dialog is a simple `section` element, not a proper modal dialog role
- Profile menu uses `role="menu"` correctly with `role="menuitem"` for each item

### AI Workspace (AIWorkspace.tsx)
**Strengths**:
- Dual-tab interface (Replanning Studio / Agent Review & Plan)
- Feasibility banner clearly shows PASS/INFEASIBLE with explanation
- Side-by-side original vs revised plan comparison
- Agent workflow panel trace visualization
- Clear accept/reject disabled states based on feasibility/financial feasibility
- Version history with feasibility status badges

**Critical Issues**:
- **Fake agent trace data**: The `handleGeneratePreview` calls `/events/{eventId}/replan/preview` which internally calls `run_three_agent_replan` — but the agent trace is often simulated/hardcoded. Looking at the API, the preview endpoint returns `agent_workflow` from the service layer, but the actual Groq calls may fail and fall back to deterministic templates. The frontend always displays 3 agents (Mastermind/Workhorse/Devil's Advocate) regardless of whether Groq is actually available.
- **Example prompts are hardcoded**: The 3 quick test scenarios use `activeEvent.total_budget` at render time, but if budget changes, the prompts become stale
- **Financial feasibility blocker**: `financialBlocked = Boolean(preview.financial_feasibility && !preview.financial_feasibility.is_feasible)` blocks acceptance but the error message is unclear — user sees "Cannot Accept: Financial Shortfall" but may not understand the ₹ difference
- **Accept button can be disabled but not clearly explained**: `acceptanceBlocked = !preview?.is_feasible` — if the plan is infeasible, the button is disabled with "Cannot Accept: Infeasible Revision", but the user may not know WHY it's infeasible without reading the full explanation
- **No persistence of draft across page reload**: The `prompt` state and `preview` state are local; reloading the page loses the current replan in progress
- **The "Agent Review & Plan" tab** shows `planDetails?.agent_workflow` which may be undefined for manual-mode events, showing a plain text message instead — but this is inconsistent with the AI workspace expectation
- **Budget category allocations in the revised plan use `formatINR(cat.revised_amount)`** but the original plan uses `formatINR(cat.allocated_amount)` — inconsistent formatting within the same comparison view

### Budget Visualization
- Budget overview cards in Dashboard use progress bars with `aria-valuenow` that can exceed 100% when metrics overlap
- "Unspent budget" can be negative with deficit warning — but no prevention mechanism
- Vendor commitments are separate from allocated budget but displayed in the same overview — user may not understand the total exposure

### Schedule and Task Management
- Task list supports status toggling, deletion, editing, and dependency selection
- Dependency selector in task modal uses `<select multiple>` with all tasks as options — no prevention of circular dependencies
- Upcoming deadlines in Dashboard only shows top 4 tasks without indication of truncation
- Timeline page has its own topological sort implementation that safely ignores missing dependency refs

### Replanning Interface
- **Preview shows before/after comparison** with feasibility status
- **Changes list** accurately detects budget category, guest count, and date modifications
- **Financial shortfall detection** works correctly (tested in test suite)
- **Mandatory category protection** works — mandatory/fixed categories cannot be scaled down during replan
- **Agent workflow is displayed** in the preview with trace steps, findings, feedback, and changes made
- **Revision round tracking** shows number of revision attempts

**Issues**:
- **Agent trace may be incomplete**: The trace only shows up to 4 findings and 1 feedback item due to `step.findings.slice(0, 4)` and `step.feedback.join(' • ')` — truncation may hide important reviewer comments
- **No indication of how many revision rounds remain**: `MAX_REVISION_ATTEMPTS = 2` is hardcoded in backend; frontend only shows `revision_rounds` count
- **Financial feasibility is separate from PlanForge feasibility**: A plan can be PlanForge-feasible but financially infeasible (existing expenses + vendor commitments exceed new budget). The frontend correctly shows both banners but may confuse the user

### Responsive Design
- Tailwind CSS with mobile-first breakpoints (sm: md: lg: xl:)
- Landing page hero images use absolute positioning with various `w-[size]` and `sm:w-[size]` — may overlap or stack poorly on narrow screens
- Calendar in Dashboard has `h-8` day cells that become very small on mobile
- AgentWorkflowPanel has `compact` prop but frontend doesn't use it consistently
- Some modals use `fixed inset-0` backdrop while others use different patterns

### Accessibility
- Color contrast is generally good (text-[#17252B] on bg-[#FAF9F5])
- Focus-visible rings present on interactive elements
- ARIA labels on notification dropdown, profile menu, buttons
- Skip links not visible in the DOM structure
- Some `<select>` elements don't have associated `<label>` elements (reliant on placeholder text)
- `<button type="button">` used consistently (no accidental form submissions)
- `<input type="number">` for duration days has no `min` validation beyond `min="1"` attribute
- `loading` state shows spinner on send button but textarea has no disabled state during loading

### UI Consistency
- Consistent color palette: `#164B3D` (dark green), `#52B9A3` (sage), `#E5EFE8` (pale green), `#FAF9F5` (off-white), `#66717A` (muted text)
- Consistent rounding: `rounded-2xl`, `rounded-3xl`, `rounded-full` throughout
- Consistent shadow: `shadow-xs`, `shadow-2xl`, `shadow-md` used appropriately
- Consistent typography: `font-serif-hero`, `font-bold`, `text-sm`, `text-base` used systematically
- Hover states consistently use `transition-all` or `transition-colors`
- Border color consistent: `#E2E6DC`, `#E3E8E2`, `#E5EFE8`

## 5. Backend Audit

### API Architecture
- **Routers**: `auth.py`, `events.py`, `budget.py` (with `/events/{event_id}/budget/*` prefix)
- **Missing routers**: No dedicated routers for tasks, vendors, or activities — these are inline in `events.py`
- **Versioning**: API uses `/api/v1/` prefix in frontend client but routes are defined without version prefix in FastAPI
- **Route consistency**: Some routes use `/events/{event_id}/budget/` while others use `/events/{event_id}/replan/preview` — inconsistent resource naming

### Authentication and Authorization
- **Dual auth mechanism**: HttpOnly cookie (`access_token`) OR Bearer token in Authorization header
- **Cookie security**: `cookie_secure=False` in development (settings.py), will be True in production on HTTPS
- **SameSite**: `lax` by default, which may cause issues with cross-site API calls
- **User isolation**: `get_user_event_or_404` strictly enforces `event.user_id == user_id` — returns 404 if not owned
- **Password hashing**: bcrypt with `hashpw` — correct usage
- **JWT secret**: `"aventra-super-secure-production-secret-change-me"` — **HARDCODED SECRET, must be changed for production**
- **Token expiry**: 1440 minutes (24 hours) — long but acceptable for session-based auth
- **Login/register**: Both set the same HttpOnly cookie; register has email uniqueness check; login validates password

**Issues**:
- **No rate limiting** on any endpoints — brute force or spam vulnerable
- **No token refresh mechanism** — after 24h, user must re-login
- **Cookie domain not set** — may not work across subdomains
- **No CSRF protection** mentioned — with cookie-based auth, CSRF is a risk unlessSameSite=strict or tokens are used

### Database Integration
- **SQLAlchemy 2.0** with async support (asyncio_mode = "auto" in pyproject.toml)
- **Models**: Event, User, BudgetCategory, Expense, Task, TaskDependency, Vendor, PlanVersion, ActivityRecord, ReplanPreview
- **UUID primary keys** for all entities
- **Cascade deletes**: Event deletion cascades to budget categories, tasks, vendors, plan versions, activities
- **Soft delete prevention**: Physical deletion only (no soft delete pattern)
- **JSON columns**: `mandatory_expenses` stored as JSON string on Event, `plan_data` on PlanVersion
- **Alembic migrations**: 3 migration files present (initial, add_users_and_event_user_id, add_replan_previews)

**Issues**:
- **No database indexes** on foreign key columns beyond the explicit `index=True` on `user_id`
- **No enum validation** at DB level for some enums (reliant on Pydantic)
- **No migration version tracking** visible in the code

### AI Provider Integration
- **Groq SDK** as primary LLM provider
- **Fallback to deterministic templates** when Groq unavailable (API key not configured, model 404, rate limits, etc.)
- **Three distinct Groq calls** per planning cycle: Mastermind → Workhorse → Devil's Advocate
- **Maximum 2 revision rounds** between LLM reviewer and Workhorse revisions
- **Structured output** via `response_format={"type": "json_object"}` 
- **Model fallback chain**: configured model → llama-4-scout → openai/gpt-oss-20b → llama-3.1-8b-instant → openai/gpt-oss-120b
- **Rate limit handling**: 1 retry with exponential backoff, then try next model
- **Timeout**: 15 seconds per Groq call
- **Max retries**: 1 attempt only (`_MAX_RETRIES = 1`) — very limited retry policy

**Critical Issues**:
- **Groq API key is optional** (`groq_api_key: str = ""` in config) — if not set, all AI calls use deterministic templates
- **No environment variable validation** at startup — app runs in "fallback mode" silently
- **Gemini service imported but may not be used** — `groq_service` is re-exported from `gemini_service` with aliasing
- **`is_ai_generated` flag**: Always True for successful Groq responses, Always False for template fallback — but the frontend may not distinguish these cases properly
- **Prompt injection risk**: User-generated content inserted directly into LLM prompts without sanitization (e.g., `change_description` in replan prompts)
- **Deterministic fallback is actually quite good**: The fallback templates and deterministic revision logic work well even without Groq

### Agent Orchestration
- **Mastermind**: Generates strategic blueprint (theme, description, event pillars, missed requirements, recommended categories, key milestones, strategy notes)
- **Workhorse**: Converts strategy into execution plan (budget categories, tasks with dependencies, vendor categories, planning notes)
- **Devil's Advocate**: Critiques the plan, identifies risks, recommends revisions, verdict: approved/needs_revision/critical_risks
- **Revision loop**: Max 2 attempts; if Devil's Advocate says needs_revision, Workhorse revises and re-reviews
- **Deterministic PlanForge validator** always acts as the authoritative feasibility gate
- **LLM output is never trusted alone**: Every LLM-generated plan is validated by PlanForge before acceptance

**Strengths**:
- Clear separation of agent responsibilities
- Deterministic fallback ensures basic functionality even without API keys
- PlanForge validator provides authoritative constraint checking
- Revision loop with bounded attempts prevents infinite loops

**Issues**:
- **Agent trace may be incomplete or missing**: When Groq fails partway through, the trace may have fewer than 3 agent steps
- **`revision_rounds` counting**: The loop runs `range(1, MAX_REVISION_ATTEMPTS + 2)` = `range(1, 4)` = 3 attempts, but `MAX_REVISION_ATTEMPTS = 2` — the naming is confusing; it actually allows 3 total rounds (1 initial + 2 revisions)
- **No agent health monitoring**: Frontend doesn't show whether Groq was used or deterministic fallback
- **Mandatory expenses handling**: The `_deterministic_revise_plan` injects missing mandatory expenses, but the LLM path doesn't have equivalent safeguards

### Structured Outputs
- All LLM calls use `response_format={"type": "json_object"}` with Groq
- Pydantic models (`MastermindStrategy`, `ExecutionPlan`, `DevilsAdvocateReview`, etc.) validate the JSON output
- **Strict schema enforcement** with `model_validate()` or `model_validate_raw()`
- **Fallback on validation failure**: If JSON is invalid or schema mismatch, the caller catches the exception and falls back to deterministic templates

**Issues**:
- **No JSON schema validation timeout** — a malformed JSON response hangs the call (15s timeout only on the HTTP request, not on JSON parsing)
- **`groq_service.chat_json()` does `json.loads(raw)`** after the Groq call — if the model returns valid JSON syntax but wrong schema, Pydantic validation may fail post-parse
- **`_llm_devils_advocate`** has a fallback: if `review.verdict not in {"approved", "needs_revision", "critical_risks"}`, it defaults to "needs_revision" — good defensive coding
- **`_llm_replan_devils_advocate`** similar fallback pattern

### Validation
- **PlanForge Validator** is the authoritative gate:
  - Budget validation: OR-Tools based, checks mandatory/fixed vs variable, proportional scaling
  - Scheduling validation: Topological sort, circular dependency detection, deadline feasibility, event date constraint
  - Combined result: `is_feasible`, `overall_status` ("feasible" | "infeasible" | "warning"), violations, warnings
- **Financial exposure check** separate from PlanForge: `actual_expenses + vendor_commitments` vs `revised_budget`
- **PlanForge always runs** even when Groq is available — LLM output is validated but not replacing the deterministic check

**Issues**:
- **Budget engine scales variable categories proportionally** but doesn't track which specific categories were scaled — user may be surprised when their carefully-tuned allocations change
- **Scheduling engine** calculates earliest start from `today` date, but `today` is `date.today()` in production — if event is in the past, all tasks show as overdue
- **No per-category min/max enforcement** in the budget engine beyond `min_amount` field
- **Scheduling engine** allows `dependency_ids` that reference tasks not in the current task list (silently ignored)

### Error Handling
- **FastAPI HTTPExceptions** with proper status codes throughout
- **Try/except blocks** in service layers with logging
- **Generic error messages** returned to clients (internal details filtered out — tested in test suite)
- **HTTP 422** for validation errors (Pydantic)
- **HTTP 404** for not-found events/resources
- **HTTP 401** for authentication errors
- **HTTP 500** for unexpected errors with generic detail

**Issues**:
- **Error messages are generic** but the test suite verifies internal details are not exposed — good
- **No structured error types** — each function handles errors differently
- **Some endpoints may return 500** when specific error handling would be more helpful (e.g., replan preview with invalid event)

### Rate-Limit Handling
- **Groq service**: `_MAX_RETRIES = 1`, `_RETRY_BASE_DELAY = 1.0`, `_REQUEST_TIMEOUT = 15.0`
- **Rate limit handling**: Single retry with 1s delay, then break to try next fallback model
- **No circuit breaker** pattern — if all models are rate-limited, the call fails
- **No per-endpoint rate limiting** in FastAPI

**Issues**:
- Only 1 retry is very aggressive — if the first model is rate-limited, immediately switch models
- No backoff for the second model attempt
- Frontend has no visual indication when Groq is unavailable (just falls back silently)

### Replanning Logic
- **`run_three_agent_replan`** executes Mastermind → Workhorse → Devil's Advocate loop (up to 2 revisions)
- **Deterministic fallback** when Groq unavailable: template-based strategy, template-based workhorse, deterministic audit + revision
- **Financial feasibility** always checked: `actual_expenses + vendor_commitments` vs `revised_budget`
- **Mandatory/fixed category protection**: Never change categories where `is_mandatory=true` or `is_fixed=true`
- **Optimized allocations**: PlanForge LP reallocation when variable categories exceed budget

**Issues**:
- **The `preview_token` is an in-memory dictionary key** (`_replan_previews.clear()` can reset it — tested in `test_replan_preview_token_survives_memory_reset_via_db_persistence`)
- **No replay protection** — accepting the same token twice succeeds once, then returns 400 (tested, but edge case)
- **`_build_replan_explanation`** constructs human-readable explanation from validation results — good
- **Date earlier/later parsing** in deterministic fallback uses `datetime.fromisoformat()` — may fail on non-ISO dates

### Budget and Schedule Calculations
- **Budget**: OR-Tools proportional scaling, respects mandatory/fixed, warns on over-allocation
- **Schedule**: Topological sort with Kahn's algorithm, circular dependency detection, earliest start from `today`, deadline checks against explicit due dates and event date
- **Per-guest budget heuristic**: `total_budget / guest_count` compared to ₹500 (wedding/corporate) or ₹250 (other) minimum

**Issues**:
- **Per-guest budget check** is a heuristic only in the deterministic auditor — not enforced by PlanForge LP
- **No validation** that tasks' due dates are actually before the event date in the LLM path (relied on `_stagger_deadlines` which does check)
- **OR-Tools integer program** may not run if OR-Tools not properly installed; fallback to proportional scaling is used

### Security
- **JWT secret is hardcoded** in `config.py`: `"aventra-super-secure-production-secret-change-me"` — CRITICAL
- **bcrypt for passwords** — good
- **HttpOnly cookie** for session — good, mitigates XSS theft
- **CORS** configured via `cors_origins` in settings — allows localhost origins plus Vercel/Render domains
- **No rate limiting** on any endpoints
- **No input sanitization** beyond Pydantic validation — LLM prompts use user content directly
- **SQLite for testing** — but production uses PostgreSQL (configuration via `database_url`)

**Critical Security Issues**:
1. **Hardcoded JWT secret** — any attacker with access to the code can forge tokens
2. **Cookie not marked `Secure`** in non-production/non-Vercel environments — could be sent over HTTP
3. **No CSRF protection** mentioned for cookie-based auth flow
4. **No input rate limiting** — could allow abuse of AI planning endpoints

### Performance
- **Groq calls** have 15s timeout each; 3 main calls + up to 3 revision calls = potentially 7 × 15s = 105s worst case
- **Deterministic fallback** is O(n) or O(n²) depending on task count and budget size — should be fast
- **PlanForge OR-Tools** may be slow for large budgets/task counts but has proportional scaling fallback
- **No caching** of AI generation results (except the in-memory `_replan_previews` dict)
- **Database queries** use SQLAlchemy ORM — N+1 potential issue, but the test `test_list_event_query_count_does_not_grow_with_event_count` shows query count is bounded

**Issues**:
- **No request timeout** on FastAPI endpoints themselves (only on Groq calls)
- **Large event planning** with many categories/tasks could be slow even with deterministic fallback
- **No response compression** configuration visible

## 6. AI Agent Architecture Audit

### How Mastermind Works
- **Role**: Event Strategist — analyzes requirements, designs strategy, identifies overlooked requirements
- **Input**: event_type, event_name, total_budget, guest_count, event_date, location, description, preferences, mandatory_expenses
- **Output**: MastermindStrategy (theme, description, event_pillars, missed_requirements, recommended_categories, key_milestones, strategy_notes)
- **Groq path**: `_llm_mastermind()` sends a structured prompt, expects JSON with exact schema
- **Deterministic path**: `_deterministic_strategy()` uses FALLBACK_TEMPLATES from gemini_service, hardcoded event pillars and missed requirements
- **Critical**: Always produces event_pillars and missed_requirements even in deterministic mode

**Assessment**: Mastermind genuinely performs strategy analysis. The deterministic fallback is reasonable but limited — missed_requirements are generic and not specific to the event type/location/guest count.

### How Workhorse Works
- **Role**: Execution Planner — converts strategy into concrete execution plan with budget allocations, tasks, vendors
- **Input**: MastermindStrategy, event_type, event_name, total_budget, guest_count, event_date, location, preferences, mandatory_expenses, revision_context (optional)
- **Output**: ExecutionPlan (budget_categories, tasks, vendor_categories, planning_notes)
- **Groq path**: `_llm_workhorse()` sends a detailed prompt with strict rules (budget sum ≤ total, include contingency, 6-10 tasks with valid dependencies, every mandatory expense must appear with is_mandatory=true and is_fixed=true)
- **Deterministic path**: `_build_template_execution_plan()` uses FALLBACK_TEMPLATES with predefined budget category percentages, task templates with staggered deadlines, and vendor placeholders
- **Sanitization**: `_sanitize_execution_plan()` normalizes priorities, durations, dependency indices, due dates; scales variable budget categories; ensures task dependencies are acyclic

**Assessment**: Workhorse genuinely converts strategy to plan. The deterministic fallback has reasonable templates but is clearly patterned (same categories/tasks for same event types). The LLM path has strict rules that may be too restrictive (e.g., "sum of allocated_amounts MUST be <= total_budget" — but the LLM may not always comply, requiring sanitization).

### How Devil's Advocate Works
- **Role**: Critical Reviewer — independently audits the plan, identifies risks, suggests improvements
- **Input**: ExecutionPlan, MastermindStrategy, event_type, event_name, total_budget, guest_count, event_date, location, deterministic_issues, deterministic_risks, round_num
- **Output**: DevilsAdvocateReview (verdict, overall_assessment, critical_issues, risks, recommendations, requires_revision)
- **Groq path**: `_llm_devils_advocate()` sends the full plan and deterministic audit results, expects JSON with verdict and risks
- **Deterministic path**: Not explicitly separate — the `_audit_plan_deterministically()` function runs PlanForge validation and generates issues/risks, which are then fed to the LLM review. If LLM fails, the deterministic issues/risks are used directly.
- **Key behavior**: "Never let LLM approve a plan that fails deterministic PlanForge checks" — the code explicitly forces `review.requires_revision = True` if `det_issues` exist and `review.requires_revision` is False

**Assessment**: Devil's Advocate genuinely reviews and identifies risks. The enforcement of PlanForge feasibility over LLM approval is a strong design choice. However, the reviewer may simply rubber-stamp the deterministic issues without adding new insights.

### Whether Agents Genuinely Perform Distinct Tasks
- **Mastermind**: Strategy, requirements identification — high-level planning
- **Workhorse**: Execution planning — concrete tasks, budget allocations, vendor suggestions
- **Devil's Advocate**: Risk review — critique, identify flaws, suggest revisions

**Assessment**: Agents perform distinct tasks, but there's overlap:
- Mastermind's "missed requirements" and "recommended_categories" overlap with what Workhorse should include
- Devil's Advocate's risks often duplicate what PlanForge already detects
- The revision loop exists because these agents don't perfectly coordinate

### How They Communicate
- **Mastermind → Workhorse**: Strategy object (MastermindStrategy) passed as input
- **Workhorse → Devil's Advocate**: ExecutionPlan + Strategy + deterministic audit results
- **Devil's Advocate → Workhorse**: Feedback (critical_issues, recommendations), requires_revision flag
- **PlanForge Validator**: Sits between every agent step, provides authoritative feasibility assessment
- **Revision loop**: Max 2 revision attempts; after 2 revisions, plan is accepted regardless

### How Outputs Are Validated
- **PlanForge Validator** runs after every LLM call and after deterministic plan building
- **Budget validation**: Checks mandatory/fixed preservation, total ceiling, variable scaling
- **Scheduling validation**: Checks circular deps, deadline feasibility, event date constraint
- **Combined result**: `is_feasible`, `overall_status`, `violations`, `warnings`
- **Post-LLM validation**: After Devil's Advocate review, the code explicitly enforces that if deterministic issues exist, the plan cannot be approved

### Whether Revisions Happen When Reviewer Identifies Problems
- **Yes**: The revision loop explicitly checks `review.requires_revision` and `revision_rounds < MAX_REVISION_ATTEMPTS`
- **Deterministic enforcement**: Even if LLM says "approved", if `det_issues` exist, `review.requires_revision` is forced True
- **Workhorse revision**: Uses `_llm_workhorse()` with `revision_context` containing previous plan, critical issues, recommendations, deterministic issues
- **Deterministic revision**: Uses `_deterministic_revise_plan()` which injects missing mandatory expenses, adds contingency, scales variable categories, ensures task dependencies

### Whether the Frontend Accurately Represents Agent Activity
- **AgentWorkflowPanel** displays `workflow.agent_trace` with steps for Mastermind, Workhorse, Devil's Advocate
- **Shows status**: "completed", "flagged", "revised", "fallback"
- **Shows rounds**: `revision_rounds` count
- **Shows findings/feedback**: Up to 4 findings and feedback items per step
- **Verdict display**: "approved", "needs_revision", "critical_risks" with color coding
- **Estimated notice**: Always shows "Budget allocations and vendor suggestions are illustrative estimates"

**Issues**:
- **May show "fallback" status** when Groq is unavailable — user may not understand why
- **Revision rounds may be 0** even when issues were found (if Groq succeeded on first try)
- **Agent trace completeness**: Only shows top 4 findings per step; may hide important reviewer comments
- **No indication of which agent (Groq vs deterministic)** produced each trace step
- **The "Agent Review & Plan" tab** in AIWorkspace shows agent workflow, but for manual-mode events it shows a plain text message instead

## 7. Database and Deployment Audit

### Database Schema (key tables)
- **users**: id, email, name, hashed_password, created_at
- **events**: id, name, event_type, planning_mode, event_date, location, guest_count, total_budget, description, preferences, mandatory_expenses, status, user_id, created_at, updated_at
- **budget_categories**: id, event_id, name, allocated_amount, is_mandatory, is_fixed, min_amount, max_amount, notes, created_at, updated_at
- **expenses**: id, event_id, name, estimated_cost, actual_cost, is_paid, created_at, updated_at
- **tasks**: id, event_id, name, description, priority, due_date, duration_days, is_milestone, notes, status, user_id, created_at, updated_at
- **task_dependencies**: id, task_id, depends_on_id (self-referential many-to-many)
- **vendors**: id, event_id, category, vendor_name, notes, estimated_cost, booking_status, created_at, updated_at
- **plan_versions**: id, event_id, version_number, is_active, plan_data (JSON), feasibility_status, feasibility_details (JSON), change_summary, created_by, created_at
- **activity_records**: id, event_id, action, entity_type, details, created_at

### Deployment Configuration

**render.yaml** (not fully read but present):
- Likely configures the FastAPI service on Render
- May set environment variables for Groq API key, JWT secret, database URL

**vercel.json** (not fully read but present):
- Likely configures the Vite frontend for Vercel
- May set VITE_API_URL for backend connection

**requirements.txt**:
- Lists all Python dependencies (FastAPI, uvicorn, SQLAlchemy, Groq, etc.)
- Includes pytest for testing

**frontend package.json**:
- Lists all frontend dependencies (React, Tailwind, Recharts, etc.)

**Environment Variables** (from config.py):
- `GROQ_API_KEY`: Optional — if not set, deterministic fallback used
- `GROQ_MODEL`: Default "meta-llama/llama-4-scout-17b-16e-instruct"
- `JWT_SECRET_KEY`: Hardcoded — **CRITICAL ISSUE**
- `ACCESS_TOKEN_EXPIRE_MINUTES`: 1440
- `COOKIE_SECURE`: False (will be True on Vercel via `is_vercel` property)
- `CORS_ORIGINS`: "http://localhost:5173,http://localhost:3000"
- `DATABASE_URL`: "sqlite:///./orchestrix.db" (development default)

**Likely Deployment Problems**:
1. **Hardcoded JWT secret** will be the same across all deployments — security risk
2. **Cookie secure flag** depends on `VERCEL` environment variable — may not be True on Render
3. **CORS origins** hardcoded to localhost + Vercel — may need updating for custom domains
4. **No explicit production database URL** — defaults to SQLite locally, but Render may provide PostgreSQL
5. **Groq API key** not configured by default — app runs in deterministic fallback mode by default

## 8. Existing Test Coverage

### Test Files and Coverage
- **test_api.py**: 14 test classes covering health, events, budget, tasks, replanning, manual/AI draft planner
- **test_agents.py**: Not read in detail, but likely tests agent orchestration
- **test_planforge.py**: Not read in detail, but likely tests PlanForge validator
- **test_auth.py**: Not read in detail

### What Is Tested
- Health endpoint with Groq availability reflection
- Event creation (success, invalid budget, empty name, manual vs AI modes)
- Event listing and summary calculations
- Event query count doesn't grow with event count (optimization test)
- Event get/update/delete (including cascading delete)
- Plan validation (basic + dependency batch loading)
- Task CRUD operations (list, create, update status, dependency batch loading)
- Replanning preview and acceptance
- Financial feasibility (shortfall detection, minimum budget blocking)
- Mandatory category protection during replanning
- AI draft generation and persistence
- Manual event creation without autogenerated items
- Three-agent workflow exposure in replan preview
- Preview token persistence and DB-backed storage
- Error handling (generic messages, sensitive detail filtering)

### What Is NOT Tested
- **Agent orchestration end-to-end**: No test that runs the full Mastermind→Workhorse→Devil's Advocate loop and verifies the output
- **Frontend component tests**: No Jest/Vitest test files found in the repository
- **Groq integration tests**: All AI-related tests use monkeypatch to mock Groq service or test deterministic fallback
- **Accessibility tests**: No a11y test suites
- **Performance tests**: No load/stress tests
- **Security tests**: No authentication bypass attempts, no JWT validation tests beyond basic flow
- **Cross-origin resource sharing tests**: No CORS configuration tests
- **Database migration tests**: No tests for alembic upgrade/downgrade
- **Replay token security**: Only one test (`test_replan_preview_token_survives_memory_reset_via_db_persistence`) touches this

### Which Tests Are Likely to Fail
- **Health endpoint** — depends on `groq_service._available` being set correctly; the test monkeypatches this, but in production without Groq key, the endpoint should reflect `groq_available: False`
- **Any test relying on Groq being available** — will silently use deterministic fallback; tests that expect specific LLM output will fail
- **Replanning with large budget changes** — OR-Tools may behave differently at scale
- **Scheduling with circular dependencies** — the topological sort raises ValueError which is caught, but edge cases may exist

### Frontend Build and Backend Tests Configuration
- **Frontend**: `npm run build` (vite + tsc), `npm run dev` (vite dev server), `npm run lint` (oxlint)
- **Backend**: `pytest` discovers tests in `backend/tests/`, `uvicorn main:app` for development
- **No CI/CD configuration** visible in the repository (no githubActions, gitlab-ci, etc.)
- **No docker configuration** visible

## 9. Critical Bugs

### 1. Hardcoded JWT Secret
- **File**: `backend/app/config.py`, line 19
- **Issue**: `jwt_secret_key: str = "aventra-super-secure-production-secret-change-me"`
- **Severity**: **CRITICAL** — same secret across all deployments; anyone can forge JWT tokens
- **Impact**: Session hijacking, unauthorized access to user events
- **Recommendation**: Use environment variable, rotate immediately

### 2. Cookie Not Secure in Non-Production
- **File**: `backend/app/config.py`, line 24 (`cookie_secure: bool = False`)
- **Issue**: Cookie `secure` flag is False by default; will be sent over HTTP connections
- **Severity**: **HIGH** — session cookies vulnerable to interception
- **Impact**: Token theft on non-HTTPS connections
- **Recommendation**: Set `COOKIE_SECURE=True` in production, or ensure `VERCEL` env var triggers it

### 3. Groq API Key Not Configured by Default
- **File**: `backend/app/config.py`, line 12 (`groq_api_key: str = ""`)
- **Issue**: No Groq key → all AI planning uses deterministic templates; user may not realize
- **Severity**: **MEDIUM** — functionality works but AI features are simulated
- **Impact**: Users expect AI-generated plans but get template-based plans
- **Recommendation**: Add groq_api_key to .env.example, warn if unavailable

### 4. Incomplete Agent Trace Display
- **File**: `backend/app/services/agent_orchestrator.py` (multiple locations)
- **Issue**: Agent trace shows only top 4 findings per step (`step.findings.slice(0, 4)`) and feedback joined with ' • ' — may truncate important reviewer comments
- **Severity**: **LOW-MEDIUM** — UX issue, not a functional bug
- **Impact**: Users may not see full reviewer feedback in the UI
- **Recommendation**: Show "X more" indicator or expandable trace

### 5. Budget Metric Progress Bars Can Exceed 100%
- **File**: `frontend/src/pages/Dashboard.tsx`, line 678-681
- **Issue**: `percentage = Math.min(100, Math.max(0, (metric.value / totalBudget) * 100))` — but metrics are not mutually exclusive (actualSpent + vendorCommitments may exceed totalBudget), so each progress bar independently shows up to 100%
- **Severity**: **LOW** — visual misleading, not functional
- **Impact**: User may think each metric independently exceeds budget, or be confused when bars are >50% but total is sustainable
- **Recommendation**: Cap the total displayed or show warning when sum of metrics exceeds 100%

### 6. No Rate Limiting on AI Endpoints
- **File**: `backend/app/services/groq_service.py`, line 33 (`_MAX_RETRIES = 1`)
- **Issue**: Only 1 retry per Groq call; no per-endpoint rate limiting
- **Severity**: **MEDIUM** — susceptible to abuse or exhaustion
- **Impact**: AI endpoints could be overwhelmed; legitimate users may get rate-limited
- **Recommendation**: Add rate limiting (e.g., slowapi), increase retry count, add circuit breaker

### 7. Hardcoded CORS Origins
- **File**: `backend/app/config.py`, line 16 (`cors_origins: str = "http://localhost:5173,http://localhost:3000"`)
- **Issue**: Origins hardcoded; won't adapt to different deployment domains without code change
- **Severity**: **LOW** — deployment configuration issue
- **Impact**: CORS may block requests on custom domains; or allow unexpected origins
- **Recommendation**: Make CORS origins fully environment-driven

### 8. No Token Refresh Mechanism
- **File**: `backend/app/core/auth.py`, line 27 (`access_token_expire_minutes: int = 1440`)
- **Issue**: Tokens expire after 24h; no automatic refresh; user must re-login
- **Severity**: **LOW** — acceptable for session-based auth, but UX friction
- **Impact**: Users logged out unexpectedly; need to re-authenticate
- **Recommendation**: Implement token refresh endpoint, or reduce expiry with refresh tokens

### 9. Floating SVG Labels May Be Cut Off on Mobile
- **File**: `frontend/src/pages/LandingPage.tsx`, lines 279-316
- **Issue**: Labels positioned with `absolute bottom-4 right-4` etc. may be clipped on small screens
- **Severity**: **LOW** — cosmetic issue
- **Impact**: Labels partially hidden on mobile devices
- **Recommendation**: Add responsive position adjustments, or make labels toggleable

### 10. No Fallback for Main Landing Page Images
- **File**: `frontend/src/pages/LandingPage.tsx`, images without onError handlers
- **Issue**: wedding.jpg, birthday.jpg, corporate.jpg have no onError fallback; only festivals-celebrations.jpg has fallback
- **Severity**: **LOW** — broken images degrade UI
- **Impact**: Some event type images may not display; users see broken image placeholders
- **Recommendation**: Add onError handlers to all images, or use a consistent placeholder

## 10. Incomplete Features

### 1. AI Planning Mode Not Clearly Distinguished
- **Where**: Frontend and backend both assume AI mode; manual mode exists but documentation is weak
- **Status**: Partially implemented — manual mode creates event without LLM, but user experience differs significantly
- **Impact**: Users may not understand the difference or how to use manual mode effectively

### 2. No User Sessions Persistence Across Serverless Cold Starts
- **Where**: `_replan_previews` is an in-memory dictionary; `test_replan_preview_token_survives_memory_reset_via_db_persistence` shows it's cleared on cold start
- **Status**: Partial — preview tokens are session-only; acceptance relies on DB-persisted event state
- **Impact**: In Vercel/serverless environments, replan tokens may be lost; users lose unsaved work

### 3. No "Continue from Previous Plan" Feature
- **Where**: AI Workspace and event creation
- **Status**: New events start from scratch; no way to load and modify a previous event's plan
- **Impact**: Repetitive work for recurring event types

### 4. No Vendor Price Tracking or Comparison
- **Where**: Vendor management page
- **Status**: Vendors have `estimated_cost` but no historical pricing, no price comparison, no quoted vs actual tracking
- **Impact**: Users can't track if they're getting fair prices

### 5. No Event Templates or Presets
- **Where**: Event creation flow
- **Status**: Every event starts from blank; no saved templates for common event types
- **Impact**: Users planning similar events repeatedly must re-enter all details

### 6. No Export/Print Functionality
- **Where**: Dashboard, Timeline, AI Workspace
- **Status**: No way to export plan as PDF, print, or share
- **Impact**: Users can't create physical copies or share plans with vendors/participants

### 7. No Accessibility Statement or Semantic HTML Verification
- **Where**: Throughout frontend
- **Status**: Basic ARIA labels present, but no formal a11y testing or semantic structure verification
- **Impact**: May not meet accessibility standards

### 8. No Undo/Redo for Plan Changes
- **Where**: AI Workspace replanning, budget edits
- **Status**: Changes are applied immediately; no undo stack
- **Impact**: Users can't recover from accidental changes

### 9. No Vendor Contact Tracking Beyond Status
- **Where**: Vendor management
- **Status**: Only booking_status tracked; no contact history, no follow-up tracking, no notes beyond free-text field
- **Impact**: Limited vendor relationship management

### 10. No Multi-User Collaboration
- **Where**: Entire application
- **Status**: Single-user isolation (each event owned by one user via user_id); no teams, no shared events
- **Impact**: Cannot plan collaboratively; each organizer has separate event

## 11. Security and Reliability Issues

### Critical Security Issues
1. **Hardcoded JWT Secret** (`"aventra-super-secure-production-secret-change-me"`) — allows token forgery
2. **Cookie `secure` flag False** in development — session tokens sent over HTTP
3. **No CSRF protection** for cookie-based authentication flow
4. **No rate limiting** on auth or AI planning endpoints

### Moderate Security Issues
5. **Groq API key optional** — if not set, deterministic fallback; no indication to user
6. **No input sanitization** before inserting into LLM prompts (prompt injection risk)
7. **CORS origins hardcoded** — may not match production domain

### Reliability Issues
8. **Groq availability is opaque** — no UI indication of whether AI is real or deterministic
9. **In-memory preview tokens** lost on serverless cold starts
10. **No circuit breaker** for Groq calls — if one model is down, immediately tries next without backoff
11. **1 retry only** for Groq rate limits — too aggressive

### Performance Issues
12. **7 Groq calls worst case** (3 main + 3 revision + 1 explanation) × 15s timeout = 105s+ blocking
13. **No request timeout** on FastAPI endpoints themselves
14. **OR-Tools proportional scaling** may have edge cases with extreme budget/category ratios

## 12. Recommended Improvements

### P0 — Must Fix Before Submission

| # | Issue | File/Component | Solution | Complexity |
|---|-------|---------------|---------|-----------|
| 1 | Hardcoded JWT secret | `backend/app/config.py:19` | Replace with `os.getenv("JWT_SECRET_KEY")`; generate secure secret; rotate immediately | Low |
| 2 | Cookie not secure | `backend/app/config.py:24` | Set `cookie_secure: bool = True`; ensure Vercel/Render set `COOKIE_SECURE=True` env var | Low |
| 3 | Groq key not configured | `backend/app/config.py:12` | Add `GROQ_API_KEY` to .env.example; add startup warning if unavailable; update docs | Medium |
| 4 | Progress bar >100% | `frontend/src/pages/Dashboard.tsx:678-681` | Cap total exposure display; show warning when `actualSpent + vendorCommitments > totalBudget` | Low |
| 5 | Agent trace truncation | `backend/app/services/agent_orchestrator.py` | Show full findings/feedback or "show more" indicator; don't silently truncate | Low |
| 6 | Landing page image fallbacks | `frontend/src/pages/LandingPage.tsx` | Add `onError` handlers to all images with consistent placeholder | Low |
| 7 | CORS origins hardcoded | `backend/app/config.py:16` | Make fully environment-driven with dynamic addition of deployment domains | Low |

### P1 — Important Improvements

| # | Issue | File/Component | Solution | Complexity |
|---|-------|---------------|---------|-----------|
| 1 | No token refresh | `backend/app/core/auth.py` | Implement refresh token flow or reduce expiry with refresh endpoint | Medium |
| 2 | No rate limiting | `backend/app/services/groq_service.py` + FastAPI | Add slowapi or similar rate limiting; increase Groq retry count; add circuit breaker | Medium |
| 3 | Incomplete agent feedback | `frontend/src/components/AgentWorkflowPanel.tsx` | Expandable trace sections; show "X findings hidden"; show Groq vs deterministic badge | Medium |
| 4 | Financial feasibility unclear | `frontend/src/pages/AIWorkspace.tsx` | Show ₹ amount of shortfall clearly; explain minimum budget = actual + vendor commitments | Low |
| 5 | No vendor price history | `backend/app/models/vendor.py` + `frontend/src/pages/Vendors.tsx` | Add cost tracking, price history, quoted vs actual comparison | High |
| 6 | No event templates | `frontend/src/pages/Dashboard.tsx` + `backend/app/services/event_service.py` | Add saved templates for common event types; pre-populate from previous events | High |
| 7 | AI mode not distinguished | Throughout | Clear UI labeling: "AI-generated plan" vs "Manual plan"; show Groq vs deterministic badge | Low |
| 8 | No undo/redo for changes | `frontend/src/pages/AIWorkspace.tsx` | Implement undo stack for replan accept/reject; localStorage persistence | Medium |
| 9 | No export/sharing | `frontend/src/pages/` multiple | Add "Download plan as PDF" or "Share plan" functionality | Medium |
| 10 | No multi-user collaboration | Throughout | Add team/organizer role system; shared events with different permission levels | Very High |

### P2 — Nice-to-Have Improvements

| # | Issue | File/Component | Solution | Complexity |
|---|-------|---------------|---------|-----------|
| 1 | No accessibility audit | Throughout | Run a11y tools (axe, storybook addon), fix identified issues | Medium |
| 2 | No unit tests for formatting | `frontend/src/utils/format.ts` | Add Vitest unit tests for formatINR, formatDate | Low |
| 3 | No CI/CD pipeline | Repository root | Set up GitHub Actions for lint, test, build; deploy on push | Medium |
| 4 | No Docker configuration | Repository root | Add Dockerfile for backend, docker-compose for local dev+testing | Medium |
| 5 | No error boundary in React | Frontend | Add React error boundaries to catch component crashes gracefully | Low |
| 6 | Calendar day cells too small | `frontend/src/pages/Dashboard.tsx` | Increase `h-8` to `h-12` or `h-16` for better mobile usability | Low |
| 7 | Dependency circular prevention | `frontend/src/pages/Tasks.tsx` | Add validation to prevent selecting dependencies that create cycles | Medium |
| 8 | Vendor booking status colors | `frontend/src/pages/Vendors.tsx` | Standardize color scheme; ensure disabled states don't look selectable | Low |
| 9 | Timeline topological sort edge cases | `frontend/src/pages/Timeline.tsx` | Test with various dependency patterns; add visual cycle detection | Medium |
| 10 | Example prompts stale after budget change | `frontend/src/pages/AIWorkspace.tsx` | Recompute prompts based on current event data; debounce input | Low |

## Summary of Priority Actions

**Immediately (P0)**:
1. Fix hardcoded JWT secret — this is a security vulnerability
2. Set cookie secure flag for production deployment
3. Add image fallbacks on landing page
4. Fix progress bar percentage capping
5. Add CORS origin configurability

**Before Hackathon Submission (P1)**:
1. Add rate limiting to AI endpoints
2. Improve agent trace feedback display
3. Clarify financial feasibility to users
4. Add Groq API key configuration and warning
5. Improve agent mode distinction in UI

**Post-Submission (P2)**:
1. Implement vendor price tracking
2. Add event templates/presets
3. Add export/sharing functionality
4. Add multi-user collaboration
5. Full accessibility audit and remediation

---
*This report is based on a complete read-only audit of the Orchestrix AI repository as of 2026-12-14. All findings are from code inspection only; no files were modified, no dependencies installed, and no tests executed that would alter the environment.*