// API client for Orchestrix AI backend
import type {
  AIDraftRequest,
  AIDraftResponse,
  EventCreateRequest,
  EventCreateResponse,
  EventItem,
  EventPlanDetails,
  EventUpdateRequest,
  TaskCreateRequest,
  TaskItem,
  TaskStatus,
  TaskUpdateRequest,
} from './types';

const API_ORIGIN = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const BASE_URL = `${API_ORIGIN}/api/v1`;

let inMemoryToken: string | null = null;

export const setAuthToken = (token: string | null) => {
  inMemoryToken = token;
};

export const getAuthToken = () => inMemoryToken;

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = path.startsWith('/api/') ? `${API_ORIGIN}${path}` : `${BASE_URL}${path}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (inMemoryToken && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${inMemoryToken}`;
  }

  const response = await fetch(url, {
    credentials: 'include', // Sends HttpOnly session cookies across requests
    ...options,
    headers,
  });

  if (!response.ok) {
    if (
      response.status === 401 &&
      !path.includes('/auth/login') &&
      !path.includes('/auth/register') &&
      !path.includes('/auth/me')
    ) {
      window.dispatchEvent(new CustomEvent('auth:unauthorized'));
    }
    const err = await response.json().catch(() => ({ detail: 'Request failed' }));
    throw new Error(err.detail || `HTTP ${response.status}`);
  }
  if (response.status === 204) return null as T;
  return response.json();
}

export const api = {
  health: () => request<any>('/api/health'),

  // Authentication
  register: (data: { email: string; password: string; name: string }) =>
    request<any>('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  login: (data: { email: string; password: string }) =>
    request<any>('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  logout: () =>
    request<any>('/auth/logout', { method: 'POST' }),
  getMe: () =>
    request<any>('/auth/me'),
  forgotPassword: (email: string) =>
    request<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  demoLogin: () =>
    request<{ access_token: string; token_type: string; user: { id: string; email: string; name: string; is_admin?: boolean; created_at?: string } }>('/auth/demo-login', {
      method: 'POST',
    }),
  resetPassword: (token: string, password: string) =>
    request<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    }),

  // Events
  createEvent: (data: EventCreateRequest) => request<EventCreateResponse>('/events/', { method: 'POST', body: JSON.stringify(data) }),
  generateAIDraft: (data: AIDraftRequest) => request<AIDraftResponse>('/events/ai-draft', { method: 'POST', body: JSON.stringify(data) }),
  conversePlanner: (data: import('./types').ConverseRequest) =>
    request<import('./types').ConverseResponse>('/planner/converse', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getPlannerLiveToken: (data: import('./types').LiveTokenRequest) =>
    request<import('./types').LiveTokenResponse>('/planner/live-token', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  listEvents: () => request<EventItem[]>('/events/'),
  getEvent: (id: string) => request<EventItem>(`/events/${id}`),
  updateEvent: (id: string, data: EventUpdateRequest) => request<EventItem>(`/events/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteEvent: (id: string) => request<void>(`/events/${id}`, { method: 'DELETE' }),
  validatePlan: (id: string) => request<any>(`/events/${id}/validate`, { method: 'POST' }),
  getPlanDetails: (id: string) => request<EventPlanDetails>(`/events/${id}/plan-details`),
  getActivities: (id: string) => request<any[]>(`/events/${id}/activities`),

  // Budget
  getBudget: (eventId: string) => request<any>(`/events/${eventId}/budget/`),
  createCategory: (eventId: string, data: any) =>
    request<any>(`/events/${eventId}/budget/categories`, { method: 'POST', body: JSON.stringify(data) }),
  updateCategory: (eventId: string, catId: string, data: any) =>
    request<any>(`/events/${eventId}/budget/categories/${catId}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCategory: (eventId: string, catId: string) =>
    request<void>(`/events/${eventId}/budget/categories/${catId}`, { method: 'DELETE' }),
  listExpenses: (eventId: string) => request<any[]>(`/events/${eventId}/budget/expenses`),
  createExpense: (eventId: string, data: any) =>
    request<any>(`/events/${eventId}/budget/expenses`, { method: 'POST', body: JSON.stringify(data) }),
  updateExpense: (eventId: string, expId: string, data: any) =>
    request<any>(`/events/${eventId}/budget/expenses/${expId}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteExpense: (eventId: string, expId: string) =>
    request<void>(`/events/${eventId}/budget/expenses/${expId}`, { method: 'DELETE' }),

  // Tasks
  listTasks: (eventId: string) => request<TaskItem[]>(`/events/${eventId}/tasks/`),
  createTask: (eventId: string, data: TaskCreateRequest) =>
    request<TaskItem>(`/events/${eventId}/tasks/`, { method: 'POST', body: JSON.stringify(data) }),
  updateTask: (eventId: string, taskId: string, data: TaskUpdateRequest) =>
    request<TaskItem>(`/events/${eventId}/tasks/${taskId}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateTaskStatus: (eventId: string, taskId: string, status: TaskStatus) =>
    request<TaskItem>(`/events/${eventId}/tasks/${taskId}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteTask: (eventId: string, taskId: string) =>
    request<void>(`/events/${eventId}/tasks/${taskId}`, { method: 'DELETE' }),

  // Vendors
  searchGoogleVendors: (data: import('./types').VendorSearchRequest) =>
    request<import('./types').VendorSearchResponse>('/api/vendors/search', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  getPlaceDetails: (placeId: string) =>
    request<import('./types').GooglePlaceResult>(
      `/api/vendors/places/${encodeURIComponent(placeId)}`
    ),
  discoverVendorsAI: (data: {
    prompt: string;
    history?: { role: 'user' | 'assistant'; content: string }[];
    current_requirements?: import('./types').VendorRequirements | null;
    event_id?: string | null;
  }) =>
    request<import('./types').VendorDiscoverResponse>('/api/vendors/discover', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  listVendors: (eventId: string) => request<import('./types').VendorItem[]>(`/events/${eventId}/vendors/`),
  createVendor: (eventId: string, data: Record<string, unknown>) =>
    request<import('./types').VendorItem>(`/events/${eventId}/vendors/`, { method: 'POST', body: JSON.stringify(data) }),
  updateVendor: (eventId: string, vendorId: string, data: Record<string, unknown>) =>
    request<import('./types').VendorItem>(`/events/${eventId}/vendors/${vendorId}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteVendor: (eventId: string, vendorId: string) =>
    request<void>(`/events/${eventId}/vendors/${vendorId}`, { method: 'DELETE' }),

  // Replanning
  previewReplan: (eventId: string, data: any) =>
    request<any>(`/events/${eventId}/replan/preview`, { method: 'POST', body: JSON.stringify(data) }),
  acceptReplan: (eventId: string, data: any) =>
    request<any>(`/events/${eventId}/replan/accept`, { method: 'POST', body: JSON.stringify(data) }),
  getPlanHistory: (eventId: string) =>
    request<any[]>(`/events/${eventId}/replan/history`),

  // Event-Day Assistant
  getCommandCenter: (eventId: string) =>
    request<import('./types').CommandCenterResponse>(`/events/${eventId}/event-day/command-center`),
  createScheduleItem: (eventId: string, data: Record<string, unknown>) =>
    request<import('./types').RunOfShowItem>(`/events/${eventId}/event-day/schedule`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateScheduleItem: (eventId: string, itemId: string, data: Record<string, unknown>) =>
    request<import('./types').RunOfShowItem>(`/events/${eventId}/event-day/schedule/${itemId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteScheduleItem: (eventId: string, itemId: string) =>
    request<void>(`/events/${eventId}/event-day/schedule/${itemId}`, { method: 'DELETE' }),
  markNotificationRead: (eventId: string, notifId: string) =>
    request<import('./types').EventNotificationItem>(
      `/events/${eventId}/event-day/notifications/${notifId}/read`,
      { method: 'POST' }
    ),
  markAllNotificationsRead: (eventId: string) =>
    request<{ ok: boolean }>(`/events/${eventId}/event-day/notifications/read-all`, {
      method: 'POST',
    }),
  createEmergencyItem: (eventId: string, data: Record<string, unknown>) =>
    request<import('./types').EmergencyPlanItem>(`/events/${eventId}/event-day/emergency`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateEmergencyItem: (eventId: string, itemId: string, data: Record<string, unknown>) =>
    request<import('./types').EmergencyPlanItem>(`/events/${eventId}/event-day/emergency/${itemId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteEmergencyItem: (eventId: string, itemId: string) =>
    request<void>(`/events/${eventId}/event-day/emergency/${itemId}`, { method: 'DELETE' }),
  seedEmergencyDefaults: (eventId: string) =>
    request<import('./types').EmergencyPlanItem[]>(`/events/${eventId}/event-day/emergency/seed-defaults`, {
      method: 'POST',
    }),
  askEventDayAssistant: (eventId: string, question: string) =>
    request<import('./types').EventDayAssistantResponse>(`/events/${eventId}/event-day/assistant`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  // Creative Studio
  generateCreativeConcept: (data: Record<string, unknown>) =>
    request<import('./types').CreativeGenerateResponse>('/creative/generate', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  generateCreativeVisual: (prompt: string, designType: string) =>
    request<{ image_data_url: string; model_used: string; disclaimer: string }>('/creative/visual-preview', {
      method: 'POST',
      body: JSON.stringify({ prompt, design_type: designType }),
    }),
  listCreativeDesigns: (eventId?: string) =>
    request<import('./types').CreativeDesignItem[]>(
      eventId ? `/creative/designs?event_id=${encodeURIComponent(eventId)}` : '/creative/designs'
    ),
  saveCreativeDesign: (data: Record<string, unknown>) =>
    request<import('./types').CreativeDesignItem>('/creative/designs', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateCreativeDesign: (designId: string, data: Record<string, unknown>) =>
    request<import('./types').CreativeDesignItem>(`/creative/designs/${designId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteCreativeDesign: (designId: string) =>
    request<void>(`/creative/designs/${designId}`, { method: 'DELETE' }),

  // Customer Experience (Gallery, Reviews, Stories, Support, Moderation)
  listFaqs: () => request<import('./types').FaqItem[]>('/community/faqs'),
  listGallery: (params?: { event_type?: string; before_after?: boolean; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.event_type && params.event_type !== 'all') qs.set('event_type', params.event_type);
    if (params?.before_after !== undefined) qs.set('before_after', String(params.before_after));
    if (params?.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<import('./types').GalleryItem[]>(`/community/gallery${suffix}`);
  },
  createGalleryItem: (data: Record<string, unknown>) =>
    request<import('./types').GalleryItem>('/community/gallery', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  listReviews: (params?: { target_type?: string; testimonials_only?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.target_type && params.target_type !== 'all') qs.set('target_type', params.target_type);
    if (params?.testimonials_only) qs.set('testimonials_only', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<import('./types').CustomerReviewItem[]>(`/community/reviews${suffix}`);
  },
  createReview: (data: Record<string, unknown>) =>
    request<import('./types').CustomerReviewItem>('/community/reviews', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  reportReview: (reviewId: string, reason: string) =>
    request<import('./types').CustomerReviewItem>(`/community/reviews/${reviewId}/report`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  listSuccessStories: (eventType?: string) =>
    request<import('./types').SuccessStoryItem[]>(
      eventType && eventType !== 'all'
        ? `/community/stories?event_type=${encodeURIComponent(eventType)}`
        : '/community/stories'
    ),
  createSuccessStory: (data: Record<string, unknown>) =>
    request<import('./types').SuccessStoryItem>('/community/stories', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  listSupportRequests: () =>
    request<import('./types').SupportRequestItem[]>('/community/support'),
  createSupportRequest: (data: Record<string, unknown>) =>
    request<import('./types').SupportRequestItem>('/community/support', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  moderateGallery: (id: string, status: string) =>
    request<import('./types').GalleryItem>(`/community/moderation/gallery/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  moderateReview: (id: string, data: { status: string; clear_reports?: boolean }) =>
    request<import('./types').CustomerReviewItem>(`/community/moderation/reviews/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  moderateStory: (id: string, status: string) =>
    request<import('./types').SuccessStoryItem>(`/community/moderation/stories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  moderateSupport: (id: string, data: { status: string; admin_notes?: string }) =>
    request<import('./types').SupportRequestItem>(`/community/moderation/support/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
};

export default api;
