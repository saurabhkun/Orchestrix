# Orchestrix AI Feature Inventory

Complete feature-by-feature reference verified against `frontend/src/App.tsx`, `frontend/src/components/Sidebar.tsx`, `frontend/src/pages/`, `frontend/src/components/`, and `backend/app/api/`.

---

## 1. Planning Modes

### Conversational and Gemini Live Voice Planning (`/planner`)
- **What it does:** Collects event type, name, date, location, guest count, budget, and preferences through a live chat or bidirectional voice session, then hands the extracted brief to the three-agent pipeline.
- **How to use it:** Open **Event Planner** (`/planner`), keep the default **Conversational** mode, type or click **Start Live Voice**, speak naturally, review the live **Event Brief** panel, and click **Generate Plan**.
- **How it works:**
  - **Text mode:** Calls `POST /api/v1/planner/converse` (Groq LLM or deterministic fallback parser) to ask only for missing fields and update `ConversationEventBrief`.
  - **Voice mode:** Requests a single-use ephemeral token from `POST /api/v1/planner/live-token` and opens a direct WebSocket to the Google Gemini Live API using `useGeminiLiveVoice.ts` and `public/audio/pcm-processor.js` (16 kHz PCM capture, barge-in audio queue clearing, and `update_event_brief` tool-call sanitization). Supports English, Hindi, Marathi, and Hinglish prompts.
  - Once ready, triggers `POST /api/v1/events/ai-draft` followed by PlanForge deterministic validation.
- **Limits:** Voice requires `GEMINI_API_KEY` on the backend and browser microphone permission. Live regional Marathi/Hinglish audio behavior depends on runtime Gemini Live model availability.
- **Screenshot:** `docs/screenshots/event-planner.png`

### Classic AI Draft and Hybrid Editing (`/planner`)
- **What it does:** Generates a complete initial plan (theme, budget categories, tasks with dependencies, and vendor categories) from a structured form, then lets the organizer edit categories, tasks, and dates before saving.
- **How to use it:** Switch to **Classic AI Form** on `/planner`, fill required fields (plus optional mandatory fixed expenses), click **Generate Plan**, edit any generated items in the review step, and click **Save Event**.
- **How it works:** Calls `POST /api/v1/events/ai-draft` (`Mastermind -> Workhorse -> Devil's Advocate` + PlanForge checks) without writing to the database; saving calls `POST /api/v1/events/`.
- **Limits:** AI-generated figures are unverified starting estimates. When `GROQ_API_KEY` is absent or fails, the deterministic 3-stage template fallback runs (`is_ai_generated: false`).
- **Screenshot:** `docs/screenshots/agent-handoff-trace.png`

### Manual Baseline Planning (`/planner`)
- **What it does:** Creates an empty event baseline directly without calling an LLM.
- **How to use it:** Switch to **Manual Baseline** on `/planner`, enter core event details, and save.
- **How it works:** Calls `POST /api/v1/events/` directly. Users then populate categories, tasks, and vendors manually in `/budget`, `/tasks`, and `/vendors`.
- **Limits:** Starts with empty budget categories, tasks, and vendors.
- **Screenshot:** Not yet captured (`docs/screenshots/planner-manual.png` missing).

---

## 2. Execution

### Dashboard (`/dashboard`)
- **What it does:** Shows priority deadlines, deduplicated plan risks, budget progress bars, interactive task completion toggles, vendor status counts, and a compact monthly calendar for the active event.
- **How to use it:** Select an event in the top bar and review overdue/upcoming items or jump directly to `/timeline`, `/workspace`, `/budget`, `/tasks`, or `/vendors`.
- **How it works:** Aggregates `GET /api/v1/events/{id}`, `/budget/`, `/tasks/`, `/vendors/`, and `/plan-details` in the frontend.
- **Limits:** Summarizes one active event at a time.
- **Screenshot:** `docs/screenshots/dashboard.png`

### My Events (`/events`)
- **What it does:** Lists all events owned by the signed-in user with search, status filter, active-event switching, and deletion.
- **How to use it:** Open `/events`, search or filter events, click an event to set it active across the workspace, or delete an event.
- **How it works:** Calls `GET /api/v1/events/` and `DELETE /api/v1/events/{id}` with per-user ownership checks.
- **Limits:** None beyond per-user ownership isolation.
- **Screenshot:** Not yet captured (`docs/screenshots/my-events.png` missing).

### Tasks (`/tasks`)
- **What it does:** Manages event preparation tasks with priority badges, milestone markers, due dates, duration in days, assignees, prerequisite `dependency_ids`, status filters, and inline status changes.
- **How to use it:** Open `/tasks`, filter by status, add/edit/delete tasks, or toggle completion directly in the list or table.
- **How it works:** Persists via `GET`, `POST`, `PUT`, `PATCH /status`, and `DELETE` under `/api/v1/events/{id}/tasks/`.
- **Limits:** No drag-and-drop Kanban board; uses a filterable checklist/table.
- **Screenshot:** `docs/screenshots/task-checklist.png`

### Timeline (`/timeline`)
- **What it does:** Displays tasks ordered by prerequisite dependencies along with PlanForge schedule conflict alerts and impossible-deadline warnings.
- **How to use it:** Open `/timeline` to inspect the topological execution sequence and earliest feasible start/end windows.
- **How it works:** Uses Kahn topological sorting (`SchedulingConstraintEngine`) via `POST /api/v1/events/{id}/validate` and task dependency data.
- **Limits:** Read-only schedule view; task edits happen in `/tasks`.
- **Screenshot:** Not yet captured (`docs/screenshots/timeline.png` missing).

### Event Day Command Center (`/event-day`)
- **What it does:** Real-time execution workspace featuring an event countdown, hourly Run-of-Show schedule with time-overlap conflict detection, live checklist, overdue/upcoming alert notifications, emergency contingency plans, and an AI Event-Day Assistant.
- **How to use it:** Open `/event-day` to add or edit hourly schedule slots, check off day-of tasks, log power/AV/weather contingency plans, or ask the Event-Day Assistant for alternatives grounded in your saved event data.
- **How it works:** Persisted in SQLAlchemy (`RunOfShowItem`, `EventNotification`, `EmergencyPlanItem`) via `/api/v1/events/{id}/event-day/*`. The assistant uses Groq with deterministic fallback and never invents vendor availability.
- **Limits:** Notification alerts appear inside the app; automated external email/push delivery is not yet connected.
- **Screenshot:** Not yet captured (`docs/screenshots/event-day.png` missing).

### AI Workspace (`/workspace`)
- **What it does:** Inspects the saved three-agent handoff trace, lets organizers request natural-language replans (budget, date, or guest changes), compares before/after previews, blocks infeasible revisions, and shows immutable `PlanVersion` history.
- **How to use it:** Open `/workspace`, enter a change request (such as cutting budget or moving the date), click **Preview Replan**, review PlanForge feasibility and diffs, and click **Accept** or discard.
- **How it works:** `POST /api/v1/events/{id}/replan/preview` runs the 3-agent replan pipeline + `PlanForgeValidator` without mutating the database. `POST /replan/accept` re-runs validation (including financial exposure) before saving a new `PlanVersion`.
- **Limits:** Rejects revisions whose budget falls below paid expenses plus booked/confirmed vendor commitments.
- **Screenshot:** Not yet captured (`docs/screenshots/ai-workspace-replan.png` missing).

### Event Settings (`/settings`)
- **What it does:** Updates event metadata (name, type, date, location, guest count, status, budget ceiling, and planning notes) with unsaved-change tracking.
- **How to use it:** Open `/settings`, edit fields, and click **Save Settings**.
- **How it works:** Calls `PUT /api/v1/events/{id}`. Explicitly notes that saving metadata does not automatically recompute budget categories or task dates (links to `/workspace` for replanning).
- **Limits:** Does not re-run AI planning on save.
- **Screenshot:** Not yet captured (`docs/screenshots/event-settings.png` missing).

---

## 3. Budget and Vendors

### Budget and Expense Management (`/budget`)
- **What it does:** Tracks total ceiling, allocated total, actual spent, remaining cash, vendor commitments, and unallocated funds; protects `is_mandatory` and `is_fixed` categories; displays an interactive donut chart paired with a text breakdown; and manages recorded expenses.
- **How to use it:** Open `/budget` to add/delete categories, record estimated vs. actual expenses, or toggle paid status.
- **How it works:** Backed by `/api/v1/events/{id}/budget/` endpoints and `financial_service.py`.
- **Limits:** Guest count changes do not automatically scale per-plate catering costs.
- **Screenshot:** `docs/screenshots/budget-management.png`

### Vendor Checklist, Google Places Search, and AI Discovery (`/vendors`)
- **What it does:** Combines an organizer-maintained vendor directory (category, quote, actual cost, contact, booking status) with real business search via Google Places (New) and natural-language AI Vendor Discovery (`AIVendorDiscovery.tsx`).
- **How to use it:** Open `/vendors` to search Google Places or describe needs in plain English (category, location, budget, guest count, style), lazily load phone/website details, compare shortlisted businesses, and save them to the event checklist.
- **How it works:** `POST /api/vendors/search` queries Google Places Text Search (New); `GET /api/vendors/places/{place_id}` lazily fetches `nationalPhoneNumber`, `internationalPhoneNumber`, and `websiteUri`; `POST /api/vendors/discover` extracts requirements and ranks results while separating verified Google facts from AI relevance scores. Note: there are no vendor promo or advertising features in the codebase.
- **Limits:** Google Places does not return live availability or custom event package pricing. Requires `GOOGLE_MAPS_API_KEY` for live business lookup.
- **Screenshot:** `docs/screenshots/vendor-directory.png`

---

## 4. Creative Studio (`/creative`)

### Theme & Decor, Moodboard, and Saved Designs
- **What it does:** Generates event creative briefs, color swatch palettes, typography pairings, 5-area decoration blueprints (stage, lighting, flowers, backdrops, table arrangements), budget-friendly swap alternatives with cost assumptions, moodboard references, optional AI image previews, and persistent saved designs attached to events.
- **How to use it:** Open `/creative`, attach an event or fill the Creative Brief, click **Generate Concept** (AI via Groq or deterministic template fallback), optionally click **Generate AI Visual Concept**, and click **Save Design**.
- **How it works:** Copy/concept generation runs via `POST /api/v1/creative/generate` (Groq or deterministic template fallback); optional visual image generation runs via `POST /api/v1/creative/visual-preview` using **Cloudflare Workers AI (`@cf/black-forest-labs/flux-1-schnell`)** when `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` are set, falling back to **Gemini (`gemini-2.5-flash-image`)** if `GEMINI_API_KEY` is configured; saved designs persist in `creative_designs` via `/api/v1/creative/designs`.
- **Limits:** AI visual previews are optional and subject to Cloudflare's daily free-tier limit (or `GEMINI_API_KEY` quota when using fallback); budget alternatives are illustrative cost assumptions, not vendor quotes.
- **Screenshot:** `docs/screenshots/creative-studio-theme.png` and `docs/screenshots/creative-studio.png`

### Invitation Studio and Poster Studio (Canva-Like Canvas Editor)
- **What it does:** Interactive 3-pane visual editor (`CanvaStudioEditor.tsx`) for invitations and event posters.
- **Real template names (`editorTypes.ts` / `CanvaStudioEditor.tsx`):**
  1. `Wedding Arch (Portrait)` (`wedding`)
  2. `मराठी / हिंदी विवाह निमंत्रण` (`wedding_hi`, Devanagari script)
  3. `Birthday Celebration` (`birthday`)
  4. `Hackathon Poster` (`hackathon_poster`)
  5. `College Fest Poster` (`college_fest`)
  6. `Corporate Summit (Landscape)` (`corporate_landscape`)
- **Canvas tools & exports:**
  - **Left sidebar (6 tabs):** Templates, Text (Heading, Subheading, Body, Hindi/Marathi Devanagari text), Uploads (PNG/JPEG/WEBP up to 1.2 MB), Backgrounds (solid, gradient, grid/dots/stripes patterns, image), Elements (shapes: `rect`, `circle`, `arch`, `pill`, `divider`, `star`, `diamond`; vector motifs: `floral`, `diya`, `sparkle`, `trophy`, `crown`), and AI Art (`POST /api/v1/creative/visual-preview` with Insert / Set BG).
  - **Stage & Properties:** Drag-and-drop move, 4-corner resize, rotation, opacity, lock/unlock, bring forward/send backward, center snap guides, zoom/fit, Portrait (`800x1120`) / Landscape (`1120x760`) / Square (`900x900`) formats, undo/redo, keyboard shortcuts, 1.5s debounced autosave, and copyable text summary.
  - **Exports (`canvasExporter.ts`):** Pure HTML5 offscreen `<canvas>` export to **PNG**, **JPG**, and **PDF** (`buildPdfFromJpegBytes`, PDF 1.4 wrapping JPEG at exact canvas dimensions).
  - **AI vs Template:** Templates, shapes, motifs, backgrounds, and PNG/JPG/PDF exports are 100% deterministic client-side; only the optional **AI Art** tab and **Generate Concept** brief copy use backend AI.
- **Limits:** AI Art is optional (uses Cloudflare Workers AI FLUX.1 schnell first, then Gemini fallback) and subject to daily free-tier limits.
- **Screenshot:** `docs/screenshots/creative-studio-canvas.png`

---

## 5. Showcase and Support (`/community`)

- **Event Galleries & Before-and-After Transformations:** Database-backed user submissions (`GalleryItem` via `GET`/`POST /api/v1/community/gallery`) filterable by event type, search query, and before/after flag. Contains real user-submitted records (not static mock data).
- **Customer Reviews and Testimonials:** Database-backed platform and vendor reviews (`CustomerReview` via `/api/v1/community/reviews`) with 1 to 5 ratings, moderation status, abuse reporting (`POST /reviews/{id}/report`), and a `Verified Event` badge (`is_verified_customer`) granted only when the user links an actual event owned by their account.
- **Success Stories:** Database-backed case studies (`SuccessStory` via `/api/v1/community/stories`) capturing event type, budget range, services used, challenges, solutions, and outcome.
- **FAQs, Support Tracking, and Admin Moderation:** 4 static in-code FAQs (`_FAQS` in `customer_experience.py`), database-backed support/complaint/suggestion tickets (`/api/v1/community/support`), and admin moderation endpoints (`/community/moderation/*`) gated by the `ADMIN_EMAILS` environment variable allowlist.
- **Screenshot:** `docs/screenshots/showcase-support.png`

---

## 6. Platform

- **Authentication, Evaluator Quick Login & Password Reset (`/login`, `/signup`, `/forgot-password`, `/reset-password`):** `bcrypt` password hashing, `PyJWT` HS256 tokens (`HttpOnly` cookie + Bearer header), one-click Evaluator Quick Login (`POST /api/v1/auth/demo-login`, `evaluator@orchestrix.ai` / `OrchestrixDemo@2026`), and single-use 15-minute reset tokens via Brevo HTTPS email.
- **Per-User Ownership Isolation:** Every event, budget, task, vendor, event-day, and creative design endpoint checks `user_id` ownership (`401` when unauthenticated, `404` for unauthorized resources).
- **PlanForge Checks, Fallback Mode & Plan History:** OR-Tools `CP-SAT` budget engine, Kahn topological schedule engine, live financial exposure guard, explicit `is_ai_generated: false` template fallback, and immutable `PlanVersion` history.

---

## Current `docs/` Files and Missing Screenshots Checklist

### Files Currently in `docs/`
- `docs/screenshots/landing-page.png`
- `docs/screenshots/dashboard.png`
- `docs/screenshots/event-planner.png`
- `docs/screenshots/agent-handoff-trace.png`
- `docs/screenshots/budget-management.png`
- `docs/screenshots/budget-categories.png`
- `docs/screenshots/task-checklist.png`
- `docs/screenshots/preparation-tasks.png`
- `docs/screenshots/vendor-directory.png`
- `docs/screenshots/creative-studio.png`
- `docs/screenshots/creative-studio-theme.png`
- `docs/screenshots/creative-studio-canvas.png`
- `docs/screenshots/showcase-support.png`
- `docs/screenshots/navbar.png`

### Missing Screenshots Checklist (Recommended Filenames)
Add these to `docs/screenshots/` if you want full visual coverage in `docs/FEATURES.md`:
- [ ] `docs/screenshots/my-events.png` (My Events list)
- [ ] `docs/screenshots/planner-manual.png` (Manual Baseline planner)
- [ ] `docs/screenshots/timeline.png` (Topological Timeline view)
- [ ] `docs/screenshots/event-day.png` (Event Day Command Center)
- [ ] `docs/screenshots/ai-workspace-replan.png` (AI Workspace replan preview & version history)
- [ ] `docs/screenshots/event-settings.png` (Event Settings form)
