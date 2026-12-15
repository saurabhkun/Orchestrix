export type EventType = 'wedding' | 'birthday' | 'college_fest' | 'community' | 'corporate' | 'other';
export type EventStatus = 'draft' | 'active' | 'completed' | 'cancelled';
export type PlanningMode = 'manual' | 'ai';

export interface EventItem {
  id: string;
  name: string;
  event_type: EventType;
  planning_mode?: PlanningMode;
  event_date: string;
  location: string;
  guest_count: number;
  total_budget: number;
  status: EventStatus;
  days_remaining: number;
  allocated_budget: number;
  unallocated_budget?: number;
  actual_expenses: number;
  unspent_budget?: number;
  remaining_budget?: number;
  task_count: number;
  completed_tasks: number;
  feasibility_status: string;
  description?: string;
  preferences?: string;
}

export interface EventCreateRequest {
  name: string;
  event_type: EventType;
  planning_mode?: PlanningMode;
  event_date: string;
  location: string;
  guest_count: number;
  total_budget: number;
  description?: string | null;
  preferences?: string | null;
  mandatory_expenses?: Record<string, unknown>[] | null;
  initial_categories?: Record<string, unknown>[] | null;
  initial_tasks?: Record<string, unknown>[] | null;
  initial_vendors?: Record<string, unknown>[] | null;
  plan_metadata?: Record<string, unknown> | null;
}

export type AIDraftRequest = Omit<EventCreateRequest, 'planning_mode' | 'initial_categories' | 'initial_tasks' | 'initial_vendors' | 'plan_metadata'>;

export interface EventUpdateRequest {
  name?: string | null;
  event_date?: string | null;
  location?: string | null;
  guest_count?: number | null;
  total_budget?: number | null;
  description?: string | null;
  preferences?: string | null;
  status?: EventStatus | null;
}

export interface AgentTraceStep {
  agent: string;
  role: string;
  round: number;
  status: string;
  summary: string;
  findings: string[];
  feedback: string[];
  changes_made: string[];
}

export interface RiskItem {
  severity: string;
  category: string;
  title: string;
  description: string;
  mitigation: string;
  source: string;
}

export interface AgentWorkflow {
  strategy?: {
    theme?: string;
    description?: string;
    event_pillars?: string[];
    missed_requirements?: string[];
    recommended_categories?: string[];
    key_milestones?: string[];
    strategy_notes?: string;
  };
  agent_trace: AgentTraceStep[];
  final_review?: {
    verdict: string;
    overall_assessment: string;
    critical_issues: string[];
    risks: RiskItem[];
    recommendations: string[];
    requires_revision: boolean;
  };
  revision_rounds: number;
  unresolved_risks: RiskItem[];
  recommendations: string[];
}

export interface EventPlanDetails {
  event_id: string;
  version_number: number;
  feasibility_status: string;
  theme?: string | null;
  description?: string | null;
  planning_notes?: string | null;
  is_ai_generated: boolean;
  agent_workflow?: AgentWorkflow | null;
  validation?: Record<string, any> | null;
  estimated_notice?: string;
}

export interface EventCreateResponse {
  id: string;
  name: string;
  event_type: string;
  planning_mode: PlanningMode;
  event_date: string;
  location: string;
  guest_count: number;
  total_budget: number;
  status: EventStatus;
  plan_theme: string;
  plan_description: string;
  planning_notes: string;
  is_ai_generated: boolean;
  feasibility: Record<string, unknown>;
  agent_workflow?: AgentWorkflow | null;
}

export interface AIDraftResponse {
  theme: string;
  description: string;
  budget_categories: Record<string, unknown>[];
  tasks: Record<string, unknown>[];
  vendor_categories: Record<string, unknown>[];
  planning_notes: string;
  is_ai_generated: boolean;
  validation: Record<string, unknown>;
  agent_workflow?: AgentWorkflow | null;
  risks?: RiskItem[];
  recommendations?: string[];
  estimated_notice?: string;
}

export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'blocked' | 'overdue';
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';

export interface TaskItem {
  id: string;
  event_id: string;
  name: string;
  description?: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_date?: string | null;
  duration_days: number;
  is_milestone: boolean;
  assigned_to?: string | null;
  notes?: string | null;
  dependency_ids: string[];
}

export interface TaskCreateRequest {
  name: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  due_date?: string | null;
  duration_days?: number;
  is_milestone?: boolean;
  assigned_to?: string | null;
  notes?: string | null;
  dependency_ids?: string[] | null;
}

export interface TaskUpdateRequest {
  name?: string | null;
  description?: string | null;
  status?: TaskStatus | null;
  priority?: TaskPriority | null;
  due_date?: string | null;
  duration_days?: number | null;
  is_milestone?: boolean | null;
  assigned_to?: string | null;
  notes?: string | null;
}

export interface GooglePlaceCoordinates {
  latitude: number;
  longitude: number;
}

export interface GooglePlaceResult {
  place_id: string;
  business_name: string;
  address?: string | null;
  category?: string | null;
  coordinates?: GooglePlaceCoordinates | null;
  google_maps_uri?: string | null;
  national_phone?: string | null;
  international_phone?: string | null;
  website_uri?: string | null;
  rating?: number | null;
  review_count?: number | null;
}

export interface VendorSearchRequest {
  query: string;
  location?: string | null;
  category?: string | null;
  limit?: number;
}

export interface VendorSearchResponse {
  query: string;
  total: number;
  results: GooglePlaceResult[];
}

export interface VendorItem {
  id: string;
  event_id?: string | null;
  user_id?: string | null;
  google_place_id?: string | null;
  category: string;
  vendor_name?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  estimated_cost?: number | null;
  actual_cost?: number | null;
  booking_status: string;
  notes?: string | null;
  created_at?: string | null;
  place_details?: GooglePlaceResult | null;
  place_details_error?: string | null;
}

export type LanguagePreference = 'auto' | 'en' | 'hi' | 'mr' | 'hinglish';

export interface MandatoryExpenseBrief {
  name: string;
  amount: number;
}

export interface ConversationEventBrief {
  name?: string | null;
  event_type?: EventType | null;
  event_date?: string | null;
  location?: string | null;
  guest_count?: number | null;
  total_budget?: number | null;
  description?: string | null;
  preferences?: string | null;
  mandatory_expenses?: MandatoryExpenseBrief[];
  inferred_fields?: string[];
}

export interface ConversationMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ConverseRequest {
  message: string;
  history: ConversationMessage[];
  current_brief: ConversationEventBrief;
  preferred_language?: LanguagePreference;
}

export interface ConverseResponse {
  reply: string;
  detected_language: 'en' | 'hi' | 'mr' | 'hinglish';
  updated_brief: ConversationEventBrief;
  missing_required: string[];
  assumptions: string[];
  ready_to_generate: boolean;
  used_ai: boolean;
  fallback_reason?: string | null;
}

export interface LiveTokenRequest {
  preferred_language?: LanguagePreference;
  current_brief: ConversationEventBrief;
}

export interface LiveTokenResponse {
  token: string;
  model: string;
  ws_url: string;
  expires_at: string;
  tools: Record<string, unknown>[];
  system_instruction: string;
}
