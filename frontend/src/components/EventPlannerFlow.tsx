import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import api from '../api/client';
import type { AIDraftResponse, ConversationEventBrief, EventType } from '../api/types';
import { useApp } from '../context/AppContext';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Input, Textarea } from '@/components/ui/8bit/input';
import { Select } from '@/components/ui/8bit/select';
import { ErrorState, LoadingState } from '@/components/app/StateNotice';
import { useToast } from '@/components/app/ToastContext';
import { formatINR } from '../utils/format';
import AgentWorkflowPanel from './AgentWorkflowPanel';
import ConversationalPlanner from './planner/ConversationalPlanner';

interface EventPlannerFlowProps {
  variant?: 'page' | 'modal';
  onCancel?: () => void;
  onCreated?: (newEvent: unknown) => void;
}

type Mode = 'conversational' | 'ai' | 'manual';
type AIStep = 'inputs' | 'review';
type FieldName = 'name' | 'eventDate' | 'location' | 'guestCount' | 'totalBudget';

const REQUEST_TIMEOUT_MS = 45000;
const SLOW_BACKEND_MS = 8000;

interface EditableBudgetCategory {
  name: string;
  allocated_amount: number;
  is_mandatory?: boolean;
  is_fixed?: boolean;
  notes?: string;
}

interface EditableTaskItem {
  name: string;
  due_date: string;
  depends_on_names?: string[];
  [key: string]: unknown;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, signal: { cancelled: boolean }): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      signal.cancelled = true;
      reject(new Error('Request timed out after 45 seconds. Please retry when the server is ready.'));
    }, timeoutMs);

    promise.then(
      (value) => {
        window.clearTimeout(timer);
        if (!signal.cancelled) {
          resolve(value);
        }
      },
      (err) => {
        window.clearTimeout(timer);
        if (!signal.cancelled) {
          reject(err);
        }
      }
    );
  });
}

export default function EventPlannerFlow({
  variant = 'page',
  onCancel,
  onCreated,
}: EventPlannerFlowProps) {
  const { refreshEvents, setActiveEventId } = useApp();
  const { showToast } = useToast();

  const [mode, setMode] = useState<Mode>('conversational');
  const [hasTouchedBrief, setHasTouchedBrief] = useState(false);
  const [savedBriefSnapshot, setSavedBriefSnapshot] = useState<ConversationEventBrief | null>(null);

  // Common Form Fields
  const [name, setName] = useState('');
  const [eventType, setEventType] = useState<EventType>('wedding');
  const [eventDate, setEventDate] = useState('');
  const [location, setLocation] = useState('');
  const [guestCount, setGuestCount] = useState<string>('100');
  const [totalBudget, setTotalBudget] = useState<string>('250000');
  const [description, setDescription] = useState('');
  const [preferences, setPreferences] = useState('');

  // Inline validation errors
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [itemError, setItemError] = useState<string | null>(null);

  // Manual Mode: Optional initial categories added by user
  const [manualCategories, setManualCategories] = useState<
    { name: string; amount: number; is_mandatory: boolean }[]
  >([]);
  const [newCatName, setNewCatName] = useState('');
  const [newCatAmount, setNewCatAmount] = useState('');
  const [newCatMandatory, setNewCatMandatory] = useState(false);

  // AI Mode State
  const [aiStep, setAiStep] = useState<AIStep>('inputs');
  const [mandatoryExpenses, setMandatoryExpenses] = useState<{ name: string; amount: number }[]>([]);
  const [newMandatoryName, setNewMandatoryName] = useState('');
  const [newMandatoryAmount, setNewMandatoryAmount] = useState('');

  // AI Draft Data for Review & Editing
  const [draftData, setDraftData] = useState<AIDraftResponse | null>(null);
  const [draftCategories, setDraftCategories] = useState<EditableBudgetCategory[]>([]);
  const [draftTasks, setDraftTasks] = useState<EditableTaskItem[]>([]);
  const [showAllBudget, setShowAllBudget] = useState(true);
  const [showAllTasks, setShowAllTasks] = useState(true);
  const [showVendors, setShowVendors] = useState(false);

  // Request lifecycle state + double-submit guard
  const [loading, setLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('Working...');
  const [slowBackend, setSlowBackend] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<'draft' | 'manual' | 'accept' | null>(null);

  const submittingRef = useRef(false);
  const activeSignalRef = useRef<{ cancelled: boolean } | null>(null);
  const lastDraftPayloadRef = useRef<Parameters<typeof api.generateAIDraft>[0] | null>(null);

  useEffect(() => {
    if (!loading) {
      setSlowBackend(false);
      return;
    }
    const slowTimer = window.setTimeout(() => {
      setSlowBackend(true);
    }, SLOW_BACKEND_MS);
    return () => window.clearTimeout(slowTimer);
  }, [loading]);

  const clearFieldError = (field: FieldName) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const syncBriefToForm = (brief: ConversationEventBrief) => {
    setSavedBriefSnapshot(brief);
    setHasTouchedBrief(true);
    if (brief.name !== undefined) setName(brief.name || '');
    if (brief.event_type) setEventType(brief.event_type);
    if (brief.event_date !== undefined) setEventDate(brief.event_date || '');
    if (brief.location !== undefined) setLocation(brief.location || '');
    if (brief.guest_count !== undefined && brief.guest_count !== null) {
      setGuestCount(String(brief.guest_count));
    }
    if (brief.total_budget !== undefined && brief.total_budget !== null) {
      setTotalBudget(String(brief.total_budget));
    }
    if (brief.description !== undefined) setDescription(brief.description || '');
    if (brief.preferences !== undefined) setPreferences(brief.preferences || '');
    if (brief.mandatory_expenses) setMandatoryExpenses(brief.mandatory_expenses);
    setFieldErrors({});
  };

  const validateFields = (override?: {
    name: string;
    eventDate: string;
    location: string;
    guestCount: number;
    totalBudget: number;
  }): boolean => {
    const next: Partial<Record<FieldName, string>> = {};
    const targetName = override ? override.name : name;
    const targetDate = override ? override.eventDate : eventDate;
    const targetLocation = override ? override.location : location;
    const parsedGuests = override ? override.guestCount : Number(guestCount);
    const parsedBudget = override ? override.totalBudget : Number(totalBudget);

    if (!targetName.trim()) {
      next.name = 'Enter an event name.';
    }
    if (!targetDate) {
      next.eventDate = 'Choose an event date.';
    }
    if (!targetLocation.trim()) {
      next.location = 'Enter a city or venue location.';
    }
    if (!Number.isFinite(parsedGuests) || parsedGuests < 1 || !Number.isInteger(parsedGuests)) {
      next.guestCount = 'Enter at least 1 guest as a whole number.';
    }
    if (!Number.isFinite(parsedBudget) || parsedBudget < 1000) {
      next.totalBudget = 'Enter a total budget of at least INR 1,000.';
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleCancelInFlight = () => {
    if (activeSignalRef.current) {
      activeSignalRef.current.cancelled = true;
    }
    submittingRef.current = false;
    setLoading(false);
    setSlowBackend(false);
    setError('Request cancelled before completion. Your form inputs were preserved.');
  };

  const handleAddManualCategory = () => {
    const amt = Number(newCatAmount);
    if (!newCatName.trim() || !Number.isFinite(amt) || amt <= 0) {
      setItemError('Enter both a category name and a positive amount.');
      return;
    }
    setItemError(null);
    setManualCategories((prev) => [
      ...prev,
      { name: newCatName.trim(), amount: amt, is_mandatory: newCatMandatory },
    ]);
    setNewCatName('');
    setNewCatAmount('');
    setNewCatMandatory(false);
  };

  const handleAddMandatory = () => {
    const amt = Number(newMandatoryAmount);
    if (!newMandatoryName.trim() || !Number.isFinite(amt) || amt <= 0) {
      setItemError('Enter both an expense item name and a positive amount.');
      return;
    }
    setItemError(null);
    setMandatoryExpenses((prev) => [...prev, { name: newMandatoryName.trim(), amount: amt }]);
    setNewMandatoryName('');
    setNewMandatoryAmount('');
  };

  const runManualCreate = async () => {
    if (submittingRef.current) return;
    setError(null);
    setItemError(null);
    if (!validateFields()) return;

    submittingRef.current = true;
    setLastAction('manual');
    setLoadingLabel('Creating manual event baseline...');
    setLoading(true);
    const signal = { cancelled: false };
    activeSignalRef.current = signal;

    try {
      const payload = {
        name: name.trim(),
        event_type: eventType,
        planning_mode: 'manual' as const,
        event_date: eventDate,
        location: location.trim(),
        guest_count: Number(guestCount),
        total_budget: Number(totalBudget),
        description: description.trim() || undefined,
        preferences: preferences.trim() || undefined,
        initial_categories:
          manualCategories.length > 0
            ? manualCategories.map((c) => ({
                name: c.name,
                allocated_amount: c.amount,
                is_mandatory: c.is_mandatory,
              }))
            : undefined,
      };

      const result = await withTimeout(api.createEvent(payload), REQUEST_TIMEOUT_MS, signal);
      await refreshEvents();
      if (result.id) {
        setActiveEventId(result.id);
      }
      onCreated?.(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create event.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      submittingRef.current = false;
      activeSignalRef.current = null;
      setLoading(false);
    }
  };

  const runGenerateDraft = async (overrideBrief?: ConversationEventBrief, retryStoredPayload = false) => {
    if (submittingRef.current) return;
    setError(null);
    setItemError(null);

    let payload: Parameters<typeof api.generateAIDraft>[0];
    if (retryStoredPayload && lastDraftPayloadRef.current) {
      payload = lastDraftPayloadRef.current;
    } else {
      if (overrideBrief) {
        syncBriefToForm(overrideBrief);
      }
      const effName = (overrideBrief ? overrideBrief.name || '' : name).trim();
      const effEventType = (overrideBrief?.event_type || eventType) as EventType;
      const effDate = overrideBrief ? overrideBrief.event_date || '' : eventDate;
      const effLocation = (overrideBrief ? overrideBrief.location || '' : location).trim();
      const effGuests = overrideBrief ? Number(overrideBrief.guest_count ?? 0) : Number(guestCount);
      const effBudget = overrideBrief ? Number(overrideBrief.total_budget ?? 0) : Number(totalBudget);
      const effDescription = (overrideBrief ? overrideBrief.description || '' : description).trim();
      const effPreferences = (overrideBrief ? overrideBrief.preferences || '' : preferences).trim();
      const effMandatory = overrideBrief?.mandatory_expenses ?? mandatoryExpenses;

      if (
        !validateFields({
          name: effName,
          eventDate: effDate,
          location: effLocation,
          guestCount: effGuests,
          totalBudget: effBudget,
        })
      ) {
        if (overrideBrief) {
          setError('Please complete all 6 required event details before generating a draft.');
        }
        return;
      }

      payload = {
        name: effName,
        event_type: effEventType,
        event_date: effDate,
        location: effLocation,
        guest_count: effGuests,
        total_budget: effBudget,
        description: effDescription || undefined,
        preferences: effPreferences || undefined,
        mandatory_expenses:
          effMandatory.length > 0
            ? (effMandatory.map((item) => ({
                name: item.name,
                amount: item.amount,
              })) as Record<string, unknown>[])
            : undefined,
      };
    }

    lastDraftPayloadRef.current = payload;
    submittingRef.current = true;
    setLastAction('draft');
    setLoadingLabel('Generating draft plan and running constraint checks...');
    setLoading(true);
    const signal = { cancelled: false };
    activeSignalRef.current = signal;

    try {
      const draft = await withTimeout(api.generateAIDraft(payload), REQUEST_TIMEOUT_MS, signal);
      setDraftData(draft);
      setDraftCategories((draft.budget_categories || []) as unknown as EditableBudgetCategory[]);
      setDraftTasks((draft.tasks || []) as unknown as EditableTaskItem[]);
      setShowAllBudget(true);
      setShowAllTasks(true);
      setShowVendors(false);
      setAiStep('review');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to generate plan draft.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      submittingRef.current = false;
      activeSignalRef.current = null;
      setLoading(false);
    }
  };

  const runAcceptDraft = async () => {
    if (submittingRef.current) return;
    setError(null);

    submittingRef.current = true;
    setLastAction('accept');
    setLoadingLabel('Saving approved plan...');
    setLoading(true);
    const signal = { cancelled: false };
    activeSignalRef.current = signal;

    try {
      const payload = {
        name: name.trim(),
        event_type: eventType,
        planning_mode: 'ai' as const,
        event_date: eventDate,
        location: location.trim(),
        guest_count: Number(guestCount),
        total_budget: Number(totalBudget),
        description: description.trim() || draftData?.description || undefined,
        preferences: preferences.trim() || undefined,
        mandatory_expenses: mandatoryExpenses.length > 0 ? mandatoryExpenses : undefined,
        initial_categories: draftCategories as unknown as Record<string, unknown>[],
        initial_tasks: draftTasks as unknown as Record<string, unknown>[],
        initial_vendors: draftData?.vendor_categories || undefined,
        plan_metadata: draftData
          ? {
              theme: draftData.theme,
              description: draftData.description,
              planning_notes: draftData.planning_notes,
              is_ai_generated: draftData.is_ai_generated,
              agent_workflow: draftData.agent_workflow || null,
            }
          : undefined,
      };

      const result = await withTimeout(api.createEvent(payload), REQUEST_TIMEOUT_MS, signal);
      await refreshEvents();
      if (result.id) {
        setActiveEventId(result.id);
      }
      setAiStep('inputs');
      setDraftData(null);
      onCreated?.(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save event plan.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      submittingRef.current = false;
      activeSignalRef.current = null;
      setLoading(false);
    }
  };

  const handleRetry = () => {
    if (lastAction === 'manual') runManualCreate();
    else if (lastAction === 'accept') runAcceptDraft();
    else runGenerateDraft(undefined, true);
  };

  const hasFormDraftInput =
    hasTouchedBrief ||
    Boolean(name.trim() || eventDate || location.trim() || description.trim() || preferences.trim() || mandatoryExpenses.length > 0);

  const conversationalInitialBrief: ConversationEventBrief | undefined = hasFormDraftInput
    ? {
        ...(savedBriefSnapshot || {}),
        name: name.trim() || undefined,
        event_type: eventType,
        event_date: eventDate || undefined,
        location: location.trim() || undefined,
        guest_count: Number(guestCount) > 0 ? Number(guestCount) : undefined,
        total_budget: Number(totalBudget) >= 1000 ? Number(totalBudget) : undefined,
        description: description.trim() || undefined,
        preferences: preferences.trim() || undefined,
        mandatory_expenses: mandatoryExpenses,
      }
    : undefined;

  const scrollBodyClass = variant === 'modal' ? 'flex-1 overflow-y-auto pr-1 space-y-5' : 'space-y-6';
  const draftBudgetSum = draftCategories.reduce(
    (sum, cat) => sum + (Number(cat.allocated_amount) || 0),
    0
  );
  const parsedCeiling = Number(totalBudget) || 0;
  const vendorSuggestions = Array.isArray(draftData?.vendor_categories)
    ? (draftData.vendor_categories as Array<{ category?: string; notes?: string }>)
    : [];

  return (
    <div className={variant === 'modal' ? 'flex flex-col flex-1 min-h-0 gap-4' : 'space-y-6'}>
      {/* Error banner with retry */}
      {error && <ErrorState message={error} onRetry={loading ? undefined : handleRetry} />}

      <div className={scrollBodyClass}>
        {aiStep === 'inputs' && (
          <div className="space-y-6">
            {/* Mode Switcher */}
            <div className={variant === 'page' ? 'border-2 border-[#1F1A17] bg-[#FBF5E9] shadow-[4px_4px_0_0_#1F1A17] p-4 sm:p-5' : ''}>
              <fieldset className="space-y-2" disabled={loading}>
                <legend className="font-retro-mono text-xs font-bold uppercase text-[#1F1A17]">
                  Planning mode
                </legend>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('conversational');
                      setError(null);
                      setItemError(null);
                    }}
                    aria-pressed={mode === 'conversational'}
                    className={`p-3.5 border-2 border-[#1F1A17] text-left cursor-pointer transition-colors ${
                      mode === 'conversational'
                        ? 'bg-[#FF6B35] text-[#1F1A17] shadow-[4px_4px_0_0_#1F1A17]'
                        : 'bg-[#FBF5E9] text-[#1F1A17] hover:bg-[#F3E9D7]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-pixel text-[17px] font-bold leading-none">
                        Conversational AI
                      </span>
                      <Badge variant={mode === 'conversational' ? 'outline' : 'secondary'} font="mono">
                        {mode === 'conversational' ? 'Selected' : 'Voice + Text'}
                      </Badge>
                    </div>
                    <p className="font-retro-body text-xs mt-1.5 text-[#1F1A17]">
                      Describe your event in English, Hindi, Marathi, or Hinglish and answer one question at a time.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMode('ai');
                      setError(null);
                      setItemError(null);
                    }}
                    aria-pressed={mode === 'ai'}
                    className={`p-3.5 border-2 border-[#1F1A17] text-left cursor-pointer transition-colors ${
                      mode === 'ai'
                        ? 'bg-[#FF6B35] text-[#1F1A17] shadow-[4px_4px_0_0_#1F1A17]'
                        : 'bg-[#FBF5E9] text-[#1F1A17] hover:bg-[#F3E9D7]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-pixel text-[17px] font-bold leading-none">
                        AI classic form
                      </span>
                      <Badge variant={mode === 'ai' ? 'outline' : 'secondary'} font="mono">
                        {mode === 'ai' ? 'Selected' : '3 agents'}
                      </Badge>
                    </div>
                    <p className="font-retro-body text-xs mt-1.5 text-[#1F1A17]">
                      Fill all fields directly to build a draft budget, timeline and risk review.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMode('manual');
                      setError(null);
                      setItemError(null);
                    }}
                    aria-pressed={mode === 'manual'}
                    className={`p-3.5 border-2 border-[#1F1A17] text-left cursor-pointer transition-colors ${
                      mode === 'manual'
                        ? 'bg-[#FF6B35] text-[#1F1A17] shadow-[4px_4px_0_0_#1F1A17]'
                        : 'bg-[#FBF5E9] text-[#1F1A17] hover:bg-[#F3E9D7]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-pixel text-[17px] font-bold leading-none">
                        Manual baseline
                      </span>
                      <Badge variant="outline" font="mono">
                        {mode === 'manual' ? 'Selected' : 'No AI calls'}
                      </Badge>
                    </div>
                    <p className="font-retro-body text-xs mt-1.5 text-[#1F1A17]">
                      Starts with an empty event baseline. Add your own tasks, budget lines and vendors.
                    </p>
                  </button>
                </div>
              </fieldset>
            </div>

            {/* Honest single working indicator while request is active */}
            {loading && (
              <div className="space-y-3">
                <LoadingState message={loadingLabel} />
                {slowBackend && (
                  <div className="border-2 border-[#1F1A17] bg-[#EADEC9] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="font-retro-body text-xs font-medium text-[#1F1A17]">
                      The server is still working on this request. You can keep waiting or cancel and retry without losing your entries.
                    </p>
                    <Button type="button" variant="outline" size="sm" onClick={handleCancelInFlight}>
                      Cancel wait
                    </Button>
                  </div>
                )}
              </div>
            )}

            {mode === 'conversational' ? (
              <ConversationalPlanner
                initialBrief={conversationalInitialBrief}
                generating={loading}
                compact={variant === 'modal'}
                onGenerateFromBrief={(brief) => runGenerateDraft(brief)}
                onEditInForm={(brief) => {
                  syncBriefToForm(brief);
                  setMode('ai');
                  setError(null);
                  setItemError(null);
                }}
              />
            ) : (
              <div className={variant === 'page' ? 'border-2 border-[#1F1A17] bg-[#FBF5E9] shadow-[4px_4px_0_0_#1F1A17] p-5 sm:p-7' : ''}>
                <form
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (mode === 'manual') runManualCreate();
                    else runGenerateDraft();
                  }}
                  className="space-y-6"
                >

            {/* Group 1: Event Basics */}
            <fieldset disabled={loading} className="space-y-4">
              <legend className="font-pixel text-[20px] font-bold text-[#1F1A17] pb-2 border-b-2 border-[#1F1A17] w-full">
                Event details
              </legend>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="planner-name"
                    className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                  >
                    Event name
                  </label>
                  <Input
                    id="planner-name"
                    type="text"
                    placeholder="Royal Garden Wedding"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      clearFieldError('name');
                    }}
                    hasError={Boolean(fieldErrors.name)}
                    aria-invalid={Boolean(fieldErrors.name)}
                    aria-describedby={fieldErrors.name ? 'planner-name-error' : undefined}
                  />
                  {fieldErrors.name && (
                    <p id="planner-name-error" role="alert" className="font-retro-body text-xs font-semibold text-[#D93A2B]">
                      {fieldErrors.name}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="planner-type"
                    className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                  >
                    Event type
                  </label>
                  <Select
                    id="planner-type"
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value as EventType)}
                  >
                    <option value="wedding">Wedding</option>
                    <option value="birthday">Birthday celebration</option>
                    <option value="college_fest">College fest</option>
                    <option value="community">Community event</option>
                    <option value="corporate">Corporate event</option>
                    <option value="other">Other event</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="planner-date"
                    className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                  >
                    Event date
                  </label>
                  <Input
                    id="planner-date"
                    type="date"
                    value={eventDate}
                    onChange={(e) => {
                      setEventDate(e.target.value);
                      clearFieldError('eventDate');
                    }}
                    hasError={Boolean(fieldErrors.eventDate)}
                    aria-invalid={Boolean(fieldErrors.eventDate)}
                    aria-describedby={fieldErrors.eventDate ? 'planner-date-error' : undefined}
                  />
                  {fieldErrors.eventDate && (
                    <p id="planner-date-error" role="alert" className="font-retro-body text-xs font-semibold text-[#D93A2B]">
                      {fieldErrors.eventDate}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="planner-location"
                    className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                  >
                    Location
                  </label>
                  <Input
                    id="planner-location"
                    type="text"
                    placeholder="Bengaluru"
                    value={location}
                    onChange={(e) => {
                      setLocation(e.target.value);
                      clearFieldError('location');
                    }}
                    hasError={Boolean(fieldErrors.location)}
                    aria-invalid={Boolean(fieldErrors.location)}
                    aria-describedby={fieldErrors.location ? 'planner-location-error' : undefined}
                  />
                  {fieldErrors.location && (
                    <p id="planner-location-error" role="alert" className="font-retro-body text-xs font-semibold text-[#D93A2B]">
                      {fieldErrors.location}
                    </p>
                  )}
                </div>
              </div>
            </fieldset>

            {/* Group 2: Scale and Budget */}
            <fieldset disabled={loading} className="space-y-4">
              <legend className="font-pixel text-[20px] font-bold text-[#1F1A17] pb-2 border-b-2 border-[#1F1A17] w-full">
                Scale and budget ceiling
              </legend>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="planner-guests"
                    className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                  >
                    Expected guests
                  </label>
                  <Input
                    id="planner-guests"
                    type="number"
                    min="1"
                    step="1"
                    value={guestCount}
                    onChange={(e) => {
                      setGuestCount(e.target.value);
                      clearFieldError('guestCount');
                    }}
                    hasError={Boolean(fieldErrors.guestCount)}
                    aria-invalid={Boolean(fieldErrors.guestCount)}
                    aria-describedby={fieldErrors.guestCount ? 'planner-guests-error' : undefined}
                  />
                  {fieldErrors.guestCount && (
                    <p id="planner-guests-error" role="alert" className="font-retro-body text-xs font-semibold text-[#D93A2B]">
                      {fieldErrors.guestCount}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="planner-budget"
                    className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                  >
                    Total budget ceiling (INR ₹)
                  </label>
                  <Input
                    id="planner-budget"
                    type="number"
                    min="1000"
                    step="1000"
                    value={totalBudget}
                    onChange={(e) => {
                      setTotalBudget(e.target.value);
                      clearFieldError('totalBudget');
                    }}
                    hasError={Boolean(fieldErrors.totalBudget)}
                    aria-invalid={Boolean(fieldErrors.totalBudget)}
                    aria-describedby={fieldErrors.totalBudget ? 'planner-budget-error' : undefined}
                  />
                  {fieldErrors.totalBudget && (
                    <p id="planner-budget-error" role="alert" className="font-retro-body text-xs font-semibold text-[#D93A2B]">
                      {fieldErrors.totalBudget}
                    </p>
                  )}
                </div>
              </div>
            </fieldset>

            {/* Group 3: Planning Notes & Mandatory Constraints */}
            <fieldset disabled={loading} className="space-y-4">
              <legend className="font-pixel text-[20px] font-bold text-[#1F1A17] pb-2 border-b-2 border-[#1F1A17] w-full">
                Planning notes and fixed costs
              </legend>

              <div className="space-y-1.5">
                <label
                  htmlFor="planner-description"
                  className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                >
                  Description (optional)
                </label>
                <Textarea
                  id="planner-description"
                  rows={2}
                  placeholder="Outline the theme, schedule format, or venue setup..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="planner-preferences"
                  className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                >
                  Preferences and constraints (optional)
                </label>
                <Input
                  id="planner-preferences"
                  type="text"
                  placeholder="Vegetarian menu, acoustic band, 10 PM outdoor curfew"
                  value={preferences}
                  onChange={(e) => setPreferences(e.target.value)}
                />
              </div>

              {mode === 'manual' ? (
                <div className="pt-4 border-t-2 border-[#1F1A17]/20 space-y-3">
                  <div>
                    <p className="font-retro-mono text-xs font-bold uppercase text-[#1F1A17]">
                      Initial budget categories (optional)
                    </p>
                    <p className="font-retro-body text-xs text-[#4D433C] mt-0.5">
                      Add starting budget lines now, or set them up later on the Budget page.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      type="text"
                      placeholder="Category name (Venue deposit)"
                      aria-label="Manual category name"
                      value={newCatName}
                      onChange={(e) => {
                        setNewCatName(e.target.value);
                        setItemError(null);
                      }}
                    />
                    <Input
                      type="number"
                      min="1"
                      placeholder="Amount (₹)"
                      aria-label="Manual category amount"
                      value={newCatAmount}
                      onChange={(e) => {
                        setNewCatAmount(e.target.value);
                        setItemError(null);
                      }}
                      className="sm:w-36"
                    />
                    <Button type="button" variant="outline" size="default" onClick={handleAddManualCategory}>
                      <Plus size={14} aria-hidden="true" />
                      Add
                    </Button>
                  </div>

                  <label className="inline-flex items-center gap-2 cursor-pointer font-retro-body text-xs font-medium text-[#1F1A17]">
                    <input
                      type="checkbox"
                      checked={newCatMandatory}
                      onChange={(e) => setNewCatMandatory(e.target.checked)}
                      className="w-4 h-4 accent-[#FF6B35]"
                    />
                    <span>Mark as mandatory expense (protected during replanning)</span>
                  </label>

                  {itemError && (
                    <p role="alert" className="font-retro-body text-xs font-semibold text-[#D93A2B]">
                      {itemError}
                    </p>
                  )}

                  {manualCategories.length > 0 && (
                    <ul className="divide-y divide-[#1F1A17]/20 border-t-2 border-[#1F1A17]/20 pt-2">
                      {manualCategories.map((c, idx) => (
                        <li key={idx} className="py-2 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <span className="font-retro-body font-bold text-[#1F1A17]">{c.name}</span>
                            {c.is_mandatory && (
                              <Badge variant="destructive" font="mono" className="ml-2">
                                Mandatory
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-retro-mono font-bold text-[#1F1A17]">{formatINR(c.amount)}</span>
                            <button
                              type="button"
                              aria-label={`Remove ${c.name}`}
                              onClick={() => setManualCategories((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-[#4D433C] hover:text-[#D93A2B] cursor-pointer"
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <div className="pt-4 border-t-2 border-[#1F1A17]/20 space-y-3">
                  <div>
                    <p className="font-retro-mono text-xs font-bold uppercase text-[#1F1A17]">
                      Mandatory fixed expenses (optional)
                    </p>
                    <p className="font-retro-body text-xs text-[#4D433C] mt-0.5">
                      Locked minimum costs that validation and replanning cannot shrink.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input
                      type="text"
                      placeholder="Fixed expense (Non-refundable hall deposit)"
                      aria-label="Mandatory expense name"
                      value={newMandatoryName}
                      onChange={(e) => {
                        setNewMandatoryName(e.target.value);
                        setItemError(null);
                      }}
                    />
                    <Input
                      type="number"
                      min="1"
                      placeholder="Amount (₹)"
                      aria-label="Mandatory expense amount"
                      value={newMandatoryAmount}
                      onChange={(e) => {
                        setNewMandatoryAmount(e.target.value);
                        setItemError(null);
                      }}
                      className="sm:w-36"
                    />
                    <Button type="button" variant="outline" size="default" onClick={handleAddMandatory}>
                      <Plus size={14} aria-hidden="true" />
                      Add
                    </Button>
                  </div>

                  {itemError && (
                    <p role="alert" className="font-retro-body text-xs font-semibold text-[#D93A2B]">
                      {itemError}
                    </p>
                  )}

                  {mandatoryExpenses.length > 0 && (
                    <ul className="divide-y divide-[#1F1A17]/20 border-t-2 border-[#1F1A17]/20 pt-2">
                      {mandatoryExpenses.map((exp, idx) => (
                        <li key={idx} className="py-2 flex items-center justify-between gap-3 text-xs">
                          <span className="font-retro-body font-bold text-[#1F1A17]">{exp.name}</span>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-retro-mono font-bold text-[#1F1A17]">{formatINR(exp.amount)}</span>
                            <button
                              type="button"
                              aria-label={`Remove ${exp.name}`}
                              onClick={() => setMandatoryExpenses((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-[#4D433C] hover:text-[#D93A2B] cursor-pointer"
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </fieldset>

            {/* Footer Submit Bar inside form */}
            <div className="pt-4 border-t-2 border-[#1F1A17] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="font-retro-mono text-xs text-[#4D433C]">
                {mode === 'manual'
                  ? 'Creates an empty event immediately without calling AI agents.'
                  : 'Generates a draft first. Nothing saves until you accept.'}
              </p>

              <div className="flex flex-wrap items-center gap-2.5">
                {onCancel && (
                  <Button type="button" variant="outline" disabled={loading} onClick={onCancel}>
                    Cancel
                  </Button>
                )}
                <Button type="submit" disabled={loading}>
                  {loading
                    ? mode === 'manual'
                      ? 'Creating event...'
                      : 'Generating draft...'
                    : mode === 'manual'
                    ? 'Create manual event'
                    : 'Generate draft plan'}
                </Button>
              </div>
            </div>
          </form>
              </div>
            )}
          </div>
        )}

        {/* Review Step: Lead with verdict + risks, then budget, tasks, vendors */}
        {aiStep === 'review' && draftData && (
          <div className="space-y-6">
            {loading && <LoadingState message={loadingLabel} />}

            {/* Draft Header Summary */}
            <Card className="p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <h2 className="font-pixel text-[22px] font-bold text-[#1F1A17] leading-tight">
                    {draftData.theme || name}
                  </h2>
                  <p className="font-retro-body text-sm text-[#4D433C]">
                    {draftData.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Badge variant={draftData.is_ai_generated ? 'success' : 'secondary'} font="mono">
                      {draftData.is_ai_generated ? 'Live model draft' : 'Deterministic fallback'}
                    </Badge>
                    <Badge
                      variant={draftData.validation?.is_feasible ? 'success' : 'destructive'}
                      font="mono"
                    >
                      Validation: {String(draftData.validation?.overall_status || 'checked')}
                    </Badge>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loading}
                  onClick={() => setAiStep('inputs')}
                >
                  Edit inputs
                </Button>
              </div>
            </Card>

            {/* 1. Verdict, Risks, Handoff Trace & Unverified Notice */}
            <AgentWorkflowPanel
              workflow={draftData.agent_workflow}
              validation={draftData.validation}
              isAiGenerated={draftData.is_ai_generated}
              estimatedNotice={draftData.estimated_notice}
            />

            {/* 2. Editable Budget Breakdown */}
            <Card className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
                <div>
                  <h3 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                    Proposed budget categories ({draftCategories.length})
                  </h3>
                  <p className="font-retro-mono text-xs text-[#4D433C] mt-1">
                    Allocated {formatINR(draftBudgetSum)} against {formatINR(parsedCeiling)} ceiling
                    {draftBudgetSum > parsedCeiling ? ' (over ceiling)' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllBudget((v) => !v)}
                  className="font-retro-mono text-xs font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] cursor-pointer"
                >
                  {showAllBudget ? 'Collapse list' : 'Show list'}
                </button>
              </div>

              {showAllBudget && (
                <div className="divide-y divide-[#1F1A17]/20">
                  {draftCategories.map((cat, idx) => (
                    <div
                      key={idx}
                      className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center gap-2"
                    >
                      <Input
                        type="text"
                        aria-label={`Budget category ${idx + 1} name`}
                        value={cat.name}
                        disabled={loading}
                        onChange={(e) => {
                          const updated = [...draftCategories];
                          updated[idx] = { ...updated[idx], name: e.target.value };
                          setDraftCategories(updated);
                        }}
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <Input
                          type="number"
                          aria-label={`Budget category ${idx + 1} amount`}
                          value={cat.allocated_amount}
                          disabled={loading}
                          onChange={(e) => {
                            const updated = [...draftCategories];
                            updated[idx] = {
                              ...updated[idx],
                              allocated_amount: Number(e.target.value),
                            };
                            setDraftCategories(updated);
                          }}
                          className="w-36 font-retro-mono"
                        />
                        <button
                          type="button"
                          disabled={loading}
                          aria-label={`Remove category ${cat.name}`}
                          onClick={() => setDraftCategories((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-2 border-2 border-[#1F1A17] bg-[#F3E9D7] text-[#1F1A17] hover:bg-[#D93A2B] hover:text-[#FBF5E9] cursor-pointer"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* 3. Editable Tasks & Deadlines */}
            <Card className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
                <div>
                  <h3 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                    Preparation tasks ({draftTasks.length})
                  </h3>
                  <p className="font-retro-mono text-xs text-[#4D433C] mt-1">
                    Staggered deadlines scheduled before {eventDate}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllTasks((v) => !v)}
                  className="font-retro-mono text-xs font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] cursor-pointer"
                >
                  {showAllTasks ? 'Collapse list' : 'Show list'}
                </button>
              </div>

              {showAllTasks && (
                <div className="divide-y divide-[#1F1A17]/20">
                  {draftTasks.map((task, idx) => (
                    <div
                      key={idx}
                      className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                    >
                      <div className="flex-1 space-y-1 min-w-0">
                        <Input
                          type="text"
                          aria-label={`Task ${idx + 1} name`}
                          value={task.name}
                          disabled={loading}
                          onChange={(e) => {
                            const updated = [...draftTasks];
                            updated[idx] = { ...updated[idx], name: e.target.value };
                            setDraftTasks(updated);
                          }}
                        />
                        {Array.isArray(task.depends_on_names) && task.depends_on_names.length > 0 && (
                          <p className="font-retro-mono text-[11px] text-[#4D433C]">
                            Depends on: {task.depends_on_names.join(', ')}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Input
                          type="date"
                          aria-label={`Task ${idx + 1} due date`}
                          value={task.due_date || ''}
                          disabled={loading}
                          onChange={(e) => {
                            const updated = [...draftTasks];
                            updated[idx] = { ...updated[idx], due_date: e.target.value };
                            setDraftTasks(updated);
                          }}
                          className="w-40 font-retro-mono"
                        />
                        <button
                          type="button"
                          disabled={loading}
                          aria-label={`Remove task ${task.name}`}
                          onClick={() => setDraftTasks((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-2 border-2 border-[#1F1A17] bg-[#F3E9D7] text-[#1F1A17] hover:bg-[#D93A2B] hover:text-[#FBF5E9] cursor-pointer"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* 4. Vendor Categories (collapsible) */}
            {vendorSuggestions.length > 0 && (
              <Card className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                      Vendor categories ({vendorSuggestions.length})
                    </h3>
                    <Badge variant="outline" font="mono">
                      Unverified estimates
                    </Badge>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowVendors((v) => !v)}
                    className="font-retro-mono text-xs font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] cursor-pointer"
                  >
                    {showVendors ? 'Hide vendors' : 'Show vendors'}
                  </button>
                </div>

                {showVendors && (
                  <ul className="pt-3 border-t-2 border-[#1F1A17]/20 divide-y divide-[#1F1A17]/20">
                    {vendorSuggestions.map((v, idx) => (
                      <li key={idx} className="py-2.5 first:pt-0 last:pb-0 space-y-0.5">
                        <p className="font-retro-body text-sm font-bold text-[#1F1A17]">
                          {v.category}
                        </p>
                        {v.notes && (
                          <p className="font-retro-body text-xs text-[#4D433C]">{v.notes}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}

            {/* Review Footer Actions */}
            <div className="pt-4 border-t-2 border-[#1F1A17] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="font-retro-mono text-xs text-[#4D433C]">
                Nothing has been saved yet. Accepting persists this draft as version 1.
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  disabled={loading}
                  onClick={() => setAiStep('inputs')}
                >
                  Discard draft
                </Button>
                <Button type="button" variant="success" disabled={loading} onClick={runAcceptDraft}>
                  {loading ? 'Saving plan...' : 'Accept and save plan'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
