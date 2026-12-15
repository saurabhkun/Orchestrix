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
  price_level?: string | null;
  photo_name?: string | null;
  rating?: number | null;
  review_count?: number | null;
}

export interface VendorRequirements {
  category?: string | null;
  location?: string | null;
  budget_inr?: number | null;
  guest_count?: number | null;
  style_preferences?: string | null;
  required_services: string[];
  limit: number;
  require_website: boolean;
  affordable_only: boolean;
}

export interface RankedVendorRecommendation {
  place: GooglePlaceResult;
  ai_relevance_score: number;
  match_reasons: string[];
  verified_facts: string[];
  caution_note: string;
}

export interface VendorDiscoverResponse {
  extracted_requirements: VendorRequirements;
  needs_clarification: boolean;
  follow_up_question?: string | null;
  search_query_used?: string | null;
  recommendations: RankedVendorRecommendation[];
  used_ai: boolean;
  fallback_reason?: string | null;
  attribution_notice: string;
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

export type ScheduleItemStatus = 'pending' | 'in_progress' | 'completed' | 'delayed';
export type EmergencyCategory =
  | 'backup_vendor'
  | 'power_av'
  | 'weather'
  | 'medical_security'
  | 'escalation'
  | 'other';

export interface RunOfShowItem {
  id: string;
  event_id: string;
  task_id?: string | null;
  title: string;
  start_time: string;
  end_time: string;
  responsible_person?: string | null;
  status: ScheduleItemStatus;
  depends_on_item_id?: string | null;
  notes?: string | null;
  has_conflict: boolean;
  conflict_reason?: string | null;
}

export interface ScheduleConflict {
  item_id: string;
  related_item_id?: string | null;
  kind: 'overlap' | 'dependency_order';
  message: string;
}

export interface EventNotificationItem {
  id: string;
  event_id: string;
  channel: 'in_app' | 'email' | 'push' | string;
  category: string;
  severity: 'info' | 'warning' | 'critical' | string;
  title: string;
  message: string;
  is_read: boolean;
  created_at?: string | null;
}

export interface EmergencyPlanItem {
  id: string;
  event_id: string;
  category: EmergencyCategory | string;
  title: string;
  contact_name?: string | null;
  contact_phone?: string | null;
  action_plan: string;
  created_at?: string | null;
}

export interface EventDayVendorContact {
  id: string;
  name: string;
  category: string;
  booking_status: string;
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  website_uri?: string | null;
  google_maps_uri?: string | null;
}

export interface CommandCenterResponse {
  event_id: string;
  event_name: string;
  event_type: string;
  event_status: string;
  location: string;
  guest_count: number;
  countdown: {
    event_date: string;
    days_remaining: number;
    phase_label: string;
  };
  budget: {
    total_budget: number;
    total_allocated: number;
    total_spent: number;
    remaining_budget: number;
    is_over_budget: boolean;
  };
  task_stats: {
    total: number;
    pending: number;
    in_progress: number;
    completed: number;
    overdue_or_delayed: number;
  };
  schedule: RunOfShowItem[];
  conflicts: ScheduleConflict[];
  vendor_contacts: EventDayVendorContact[];
  notifications: EventNotificationItem[];
  emergency_items: EmergencyPlanItem[];
}

export interface EventDayAssistantResponse {
  answer: string;
  recommended_actions: string[];
  referenced_facts: string[];
  used_ai: boolean;
  fallback_reason?: string | null;
  caution_notice: string;
}

export type CreativeDesignType = 'theme' | 'decor' | 'invitation' | 'moodboard' | 'poster';
export type CreativeBudgetTier = 'economy' | 'balanced' | 'premium';

export interface CreativeColorSwatch {
  name: string;
  hex: string;
  role: string;
}

export interface CreativeDecorSection {
  stage: string;
  lighting: string;
  flowers: string;
  backdrops: string;
  table_arrangements: string;
}

export interface CreativeBudgetAlternative {
  area: string;
  premium_option: string;
  affordable_alternative: string;
  estimated_saving_pct: string;
  cost_assumption: string;
}

export interface CreativeContentPayload {
  theme_name: string;
  description: string;
  visual_direction: string;
  typography: Record<string, string>;
  colors: CreativeColorSwatch[];
  decor?: CreativeDecorSection | null;
  moodboard_references: string[];
  budget_alternatives: CreativeBudgetAlternative[];
  cost_assumptions: string[];
  headline: string;
  subtitle: string;
  date_text: string;
  venue_text: string;
  rsvp_text: string;
  cta_text: string;
  disclaimer: string;
  canvas?: import('../components/creative/editorTypes').CanvasDocumentState;
  creative_direction?: string;
  creative_preferences?: string;
  creative_format?: import('../components/creative/editorTypes').CanvasFormat;
}

export interface CreativeGenerateResponse {
  design_type: CreativeDesignType;
  title: string;
  event_type: string;
  audience?: string | null;
  budget_tier: CreativeBudgetTier;
  target_budget?: number | null;
  content: CreativeContentPayload;
  used_ai: boolean;
  fallback_reason?: string | null;
}

export interface CreativeDesignItem {
  id: string;
  user_id: string;
  event_id?: string | null;
  design_type: CreativeDesignType | string;
  title: string;
  event_type: string;
  budget_tier: CreativeBudgetTier | string;
  target_budget?: number | null;
  content: CreativeContentPayload;
  image_data_url?: string | null;
  used_ai: boolean;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface GalleryItem {
  id: string;
  user_id: string;
  author_name?: string | null;
  event_id?: string | null;
  title: string;
  event_type: string;
  decor_style?: string | null;
  description: string;
  image_url?: string | null;
  before_image_url?: string | null;
  after_image_url?: string | null;
  is_before_after: boolean;
  moderation_status: string;
  created_at?: string | null;
}

export interface CustomerReviewItem {
  id: string;
  user_id: string;
  author_name?: string | null;
  event_id?: string | null;
  vendor_id?: string | null;
  target_type: 'platform' | 'vendor' | string;
  vendor_name?: string | null;
  rating: number;
  title: string;
  comment: string;
  is_testimonial: boolean;
  is_verified_customer: boolean;
  moderation_status: string;
  report_count: number;
  report_reason?: string | null;
  created_at?: string | null;
}

export interface SuccessStoryItem {
  id: string;
  user_id: string;
  author_name?: string | null;
  event_id?: string | null;
  title: string;
  event_type: string;
  budget_range: string;
  services_used: string;
  challenges: string;
  solutions: string;
  outcome: string;
  moderation_status: string;
  created_at?: string | null;
}

export interface SupportRequestItem {
  id: string;
  user_id: string;
  event_id?: string | null;
  request_type: 'support' | 'complaint' | 'suggestion' | string;
  subject: string;
  description: string;
  status: 'open' | 'in_review' | 'resolved' | string;
  admin_notes?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  category: string;
}
