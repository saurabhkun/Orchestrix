---
name: orchestrix-roadmap
description: Prioritized development roadmap for Orchestrix AI hackathon preparation
---
# Orchestrix AI Development Roadmap

## P0 — Must Fix Before Submission (Critical)

### 1. Fix Hardcoded JWT Secret
- **File**: `backend/app/config.py:19`
- **Current**: `jwt_secret_key: str = "aventra-super-secure-production-secret-change-me"`
- **Action**: Replace with environment variable loading; generate a secure random secret
- **Why**: Any attacker with code access can forge JWT tokens, hijack user sessions, and access/other users' events
- **Effort**: Low (15 min)

### 2. Set Cookie Secure Flag
- **File**: `backend/app/config.py:24`
- **Current**: `cookie_secure: bool = False`
- **Action**: Set `cookie_secure: bool = True`; verify Vercel/Render properly set `COOKIE_SECURE=True`
- **Why**: Without `Secure` flag, cookies can be sent over HTTP connections, vulnerable to interception
- **Effort**: Low (10 min)

### 3. Add Image Fallbacks on Landing Page
- **File**: `frontend/src/pages/LandingPage.tsx`
- **Current**: Only `festivals-celebrations.jpg` has `onError` fallback; other 3 images have none
- **Action**: Add `onError` handlers to `birthday.jpg`, `wedding.jpg`, `corporate.jpg` with consistent placeholder
- **Why**: Broken images degrade the polished presentation; professional appearance matters for hackathon
- **Effort**: Low (20 min)

### 4. Cap Budget Progress Bar Percentages
- **File**: `frontend/src/pages/Dashboard.tsx:678-681`
- **Current**: Each metric's progress bar independently caps at 100% via `Math.min(100, ...)`
- **Action**: Add warning when `actualSpent + vendorCommitments > totalBudget`; cap total exposure display
- **Why**: Metrics are not mutually exclusive; showing each at 100% is misleading when combined they exceed budget
- **Effort**: Low (15 min)

### 5. Fix CORS Origins Configuration
- **File**: `backend/app/config.py:16`
- **Current**: `cors_origins: str = "http://localhost:5173,http://localhost:3000"` (hardcoded)
- **Action**: Make fully environment-driven; add deployment domain auto-discovery via `VERCEL_URL`, `VERCEL_BRANCH_URL`, etc.
- **Why**: Origins won't adapt to custom domains; may block requests or allow unexpected origins on deployment
- **Effort**: Low (20 min)

## P1 — Important Improvements (Before Submission)

### 1. Add Rate Limiting to AI Endpoints
- **File**: `backend/app/services/groq_service.py` + FastAPI route dependencies
- **Current**: `_MAX_RETRIES = 1`; no rate limiting
- **Action**: Add slowapi or similar rate limiting; increase Groq retry count to 3; add circuit breaker pattern
- **Why**: AI endpoints vulnerable to abuse; legitimate users may get rate-limited during hackathon demo
- **Effort**: Medium (2-3 hours)

### 2. Clarify Financial Feasibility to Users
- **File**: `frontend/src/pages/AIWorkspace.tsx`
- **Current**: Shows "Financial shortfall: ₹{shortfall}. Minimum budget: {minimum_budget}" but may be confusing
- **Action**: Display clear explanation: "Your current expenses (₹X) + vendor commitments (₹Y) already total ₹Z, which exceeds the proposed budget of ₹W by ₹{shortfall}. Increase budget or renegotiate commitments."
- **Why**: Users don't understand why their accepted revision is blocked; clear explanation improves UX and reduces support questions during demo
- **Effort**: Low (20 min)

### 3. Improve Agent Trace Feedback Display
- **File**: `frontend/src/components/AgentWorkflowPanel.tsx`
- **Current**: Shows only top 4 findings per step (`step.findings.slice(0, 4)`); feedback joined with ' • ' may truncate
- **Action**: Add expandable/collapsible trace sections; show "X findings hidden" indicator; add badge showing Groq vs deterministic
- **Why**: Users may miss important reviewer feedback; transparency about AI vs deterministic mode builds trust
- **Effort**: Medium (1-2 hours)

### 4. Add Groq API Key Configuration and Warning
- **File**: `backend/app/config.py` + `.env.example`
- **Current**: `groq_api_key: str = ""` — optional, no user indication
- **Action**: Add `GROQ_API_KEY` to `.env.example`; add startup logging/warning when unavailable; display "AI using deterministic mode" badge in UI
- **Why**: Users deserve to know when "AI-generated" plans are actually deterministic templates; transparency is ethical and improves trust
- **Effort**: Low (30 min)

### 5. Improve Agent Mode Distinction in UI
- **File**: Throughout frontend (Dashboard, AIWorkspace, AIWorkspace.tsx)
- **Current**: "Three-Agent Plan" badge appears but doesn't distinguish Groq vs deterministic
- **Action**: Add clear labeling: "AI-generated plan (Groq)" vs "Manual plan" vs "Deterministic template plan"; show badge with model name if Groq available
- **Why**: Users plan differently based on mode; confusion about which mode they're using leads to unexpected results
- **Effort**: Low (30 min)

### 6. Fix Financial Feasibility Blocking Explanation in Replanning
- **File**: `frontend/src/pages/AIWorkspace.tsx` + `backend/app/services/event_service.py`
- **Current**: `financialBlocked = Boolean(preview.financial_feasibility && !preview.financial_feasibility.is_feasible)` blocks accept with "Cannot Accept: Financial Shortfall"
- **Action**: In the explanation, clearly show: "Existing actual expenses (₹X) + booked vendor commitments (₹Y) = ₹Z minimum. Proposed budget is ₹W. Shortfall: ₹{shortfall}. Increase budget or reduce committed spend."
- **Why**: User may not understand why accepted revision is blocked; clear explanation reduces confusion during hackathon demo
- **Effort**: Low (20 min)

### 7. Add Rate Limit Handling Improvements to Groq Service
- **File**: `backend/app/services/groq_service.py:33` (`_MAX_RETRIES = 1`)
- **Current**: Only 1 retry with exponential backoff; immediately tries next model on rate limit
- **Action**: Increase to 3 retries; add better model fallback sequencing; add slight delay before switching models
- **Why**: More resilient during hackathon when API usage may be higher than expected
- **Effort**: Low (15 min)

## P2 — Nice-to-Have Improvements (Post-Submission)

### 1. Implement Vendor Price History Tracking
- **Files**: `backend/app/models/vendor.py`, `frontend/src/pages/Vendors.tsx`, `backend/app/services/financial_service.py`
- **Action**: Add `actual_cost` tracking to vendors; add cost history; enable quoted vs actual comparison
- **Why**: Users can track if they're getting fair vendor pricing over time
- **Effort**: High (4-6 hours)

### 2. Add Event Templates/Presets
- **Files**: `frontend/src/pages/Dashboard.tsx`, `backend/app/services/event_service.py`, schemas
- **Action**: Add saved templates for common event types (wedding, birthday, corporate fest); allow pre-populating from previous events
- **Why**: Users planning similar events repeatedly must re-enter all details; templates improve UX and demo flow
- **Effort**: High (6-8 hours)

### 3. Add Export/Sharing Functionality
- **Files**: Various frontend pages (AIWorkspace, Dashboard, Timeline)
- **Action**: Add "Download plan as PDF" or "Share plan" button; generate shareable link or PDF download
- **Why**: Users need to share plans with vendors, family, participants; professional touch for hackathon
- **Effort**: Medium (3-4 hours)

### 4. Add React Error Boundaries
- **File**: `frontend/src/App.tsx` or wrap individual pages
- **Action**: Add error boundaries to catch component crashes gracefully instead of 500 errors
- **Why**: Improves reliability during hackathon demo; prevents single component failure from crashing entire page
- **Effort**: Low (30 min)

### 5. Add Unit Tests for Format Utilities
- **File**: `frontend/src/utils/format.ts`
- **Action**: Add Vitest unit tests for `formatINR` and `formatDate`
- **Why**: Ensures formatting functions work correctly; demonstrates test coverage during evaluation
- **Effort**: Low (30 min)

### 6. Increase Calendar Day Cell Size for Mobile
- **File**: `frontend/src/pages/Dashboard.tsx` (calendar section)
- **Current**: `h-8` height for calendar days
- **Action**: Increase to `h-12` or `h-16`; adjust text size accordingly
- **Why**: `h-8` (approx 20px) is too small for mobile; text is cramped; harder to tap
- **Effort**: Low (10 min)

### 7. Add Dependency Circular Prevention in Task Creation
- **File**: `frontend/src/pages/Tasks.tsx` (dependency selector)
- **Current**: No prevention of circular dependencies when selecting task prerequisites
- **Action**: Add validation to prevent selecting dependencies that create cycles (warn user, don't allow selection)
- **Why**: Circular dependencies break scheduling; currently silently ignored in backend but should prevent at UI level
- **Effort**: Medium (1-2 hours)

### 8. Standardize Vendor Booking Status Colors
- **File**: `frontend/src/pages/Vendors.tsx`
- **Current**: Color scheme inconsistent; disabled states may look selectable
- **Action**: Standardize: confirmed=emerald, negotiating=amber, pending=gray, contacted=amber, not_contacted=gray, cancelled=rose
- **Why**: Visual consistency; ensures "disabled" states clearly look disabled; improves UX during demo
- **Effort**: Low (15 min)

## Execution Priority

### Immediate (Complete Before Demo)
1. JWT secret fix (P0 #1)
2. Cookie secure flag (P0 #2) 
3. Landing page image fallbacks (P0 #3)
4. Progress bar capping (P0 #4)
5. CORS configuration (P0 #6)

### Before Hackathon Submission
6. Rate limiting (P1 #1)
7. Financial feasibility clarity (P1 #2)
8. Agent trace feedback (P1 #3)
9. Groq API key config (P1 #4)
10. Agent mode distinction (P1 #5)
11. Replanning financial explanation (P1 #6)
12. Groq retry improvement (P1 #8)

### After Submission
13. Vendor price history (P2 #1)
14. Event templates (P2 #2)
15. Export/sharing (P2 #3)
16. Error boundaries (P2 #4)
17. Format unit tests (P2 #5)
18. Calendar mobile sizing (P2 #6)
19. Dependency prevention (P2 #7)
20. Vendor color standardization (P2 #8)