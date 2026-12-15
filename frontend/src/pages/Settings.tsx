import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import api from '../api/client';
import type { EventItem, EventStatus } from '../api/types';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Input, Textarea } from '@/components/ui/8bit/input';
import { Select } from '@/components/ui/8bit/select';
import { PageHeader } from '@/components/app/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/app/StateNotice';
import { useToast } from '@/components/app/ToastContext';
import { APP_CONTAINER_CLASS } from '../data/landingContent';
import { formatINR } from '../utils/format';

interface SettingsFormState {
  name: string;
  event_date: string;
  location: string;
  guest_count: string;
  total_budget: string;
  status: EventStatus;
  description: string;
  preferences: string;
}

function toFormState(ev: EventItem): SettingsFormState {
  return {
    name: ev.name || '',
    event_date: ev.event_date ? ev.event_date.substring(0, 10) : '',
    location: ev.location || '',
    guest_count: String(ev.guest_count || 1),
    total_budget: String(ev.total_budget || 0),
    status: ev.status || 'active',
    description: ev.description || '',
    preferences: ev.preferences || '',
  };
}

export default function Settings() {
  const navigate = useNavigate();
  const {
    events,
    activeEventId,
    setActiveEventId,
    activeEvent,
    loading: appLoading,
    eventsError,
    refreshEvents,
    refreshActiveEvent,
  } = useApp();
  const { showToast } = useToast();

  const [formData, setFormData] = useState<SettingsFormState>(() =>
    activeEvent
      ? toFormState(activeEvent)
      : {
          name: '',
          event_date: '',
          location: '',
          guest_count: '1',
          total_budget: '0',
          status: 'active',
          description: '',
          preferences: '',
        }
  );
  const [baseline, setBaseline] = useState<SettingsFormState | null>(() =>
    activeEvent ? toFormState(activeEvent) : null
  );

  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof SettingsFormState, string>>>({});
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const lastEventIdRef = useRef<string | null>(null);
  const lastSavedNotesRef = useRef<string | null>(null);

  useEffect(() => {
    if (activeEvent) {
      const eventChanged = lastEventIdRef.current !== activeEvent.id;
      lastEventIdRef.current = activeEvent.id;
      if (eventChanged) {
        lastSavedNotesRef.current = null;
      }

      const next = toFormState(activeEvent);
      if (!eventChanged && activeEvent.preferences === undefined && lastSavedNotesRef.current !== null) {
        next.preferences = lastSavedNotesRef.current;
      }
      setFormData(next);
      setBaseline(next);
      setFieldErrors({});
      if (eventChanged) {
        setSaveSuccess(null);
      }
      setSaveError(null);
    } else {
      lastEventIdRef.current = null;
      lastSavedNotesRef.current = null;
      setBaseline(null);
    }
  }, [activeEvent]);

  const hasUnsavedChanges = Boolean(
    baseline &&
      (formData.name !== baseline.name ||
        formData.event_date !== baseline.event_date ||
        formData.location !== baseline.location ||
        formData.guest_count !== baseline.guest_count ||
        formData.total_budget !== baseline.total_budget ||
        formData.status !== baseline.status ||
        formData.description !== baseline.description ||
        formData.preferences !== baseline.preferences)
  );

  const handleFieldChange = (field: keyof SettingsFormState, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setSaveSuccess(null);
    setSaveError(null);
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleResetChanges = () => {
    if (!baseline) return;
    setFormData(baseline);
    setFieldErrors({});
    setSaveError(null);
    setSaveSuccess(null);
  };

  const validate = (): boolean => {
    const errors: Partial<Record<keyof SettingsFormState, string>> = {};
    if (!formData.name.trim()) {
      errors.name = 'Event name cannot be empty.';
    }
    if (!formData.event_date) {
      errors.event_date = 'Select an event date.';
    }
    const guests = Number(formData.guest_count);
    if (!Number.isFinite(guests) || guests < 1 || !Number.isInteger(guests)) {
      errors.guest_count = 'Enter at least 1 guest as a whole number.';
    }
    const budget = Number(formData.total_budget);
    if (!Number.isFinite(budget) || budget <= 0) {
      errors.total_budget = 'Total budget must be greater than zero.';
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEventId || submittingRef.current) return;
    setSaveSuccess(null);
    setSaveError(null);
    if (!validate()) return;

    submittingRef.current = true;
    setSaving(true);

    try {
      await api.updateEvent(activeEventId, {
        name: formData.name.trim(),
        event_date: formData.event_date,
        location: formData.location.trim(),
        guest_count: Number(formData.guest_count),
        total_budget: Number(formData.total_budget),
        status: formData.status,
        description: formData.description.trim(),
        preferences: formData.preferences.trim(),
      });
      lastSavedNotesRef.current = formData.preferences.trim();
      await Promise.all([refreshActiveEvent(), refreshEvents()]);
      const msg = 'Event settings saved.';
      setSaveSuccess(msg);
      showToast(msg, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update event settings.';
      setSaveError(msg);
      showToast(msg, 'error');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  };

  const parsedBudgetPreview = Number(formData.total_budget);

  return (
    <div className={`${APP_CONTAINER_CLASS} space-y-6`}>
      <PageHeader
        title="Event Settings"
        subtitle="Update event details, budget ceiling and planning notes for the active event."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {events.length > 0 && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="settings-event-switcher"
                  className="font-retro-mono text-xs font-bold uppercase text-[#4D433C] whitespace-nowrap"
                >
                  Event
                </label>
                <Select
                  id="settings-event-switcher"
                  value={activeEventId || ''}
                  onChange={(e) => setActiveEventId(e.target.value)}
                  className="w-52 sm:w-64"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <Button type="button" variant="outline" size="sm" onClick={() => navigate('/dashboard')}>
              Dashboard
            </Button>
          </div>
        }
      />

      {eventsError && <ErrorState message={eventsError} onRetry={refreshEvents} />}

      {appLoading && !activeEvent ? (
        <LoadingState message="Loading event settings..." />
      ) : !activeEvent ? (
        <EmptyState
          title="No active event selected"
          description="Select an existing event or create one first to edit its details and planning notes."
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button type="button" onClick={() => navigate('/planner')}>
                Create event
              </Button>
              <Button type="button" variant="outline" onClick={() => navigate('/events')}>
                View events
              </Button>
            </div>
          }
        />
      ) : (
        <Card className="p-5 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b-2 border-[#1F1A17]">
            <div>
              <h2 className="font-retro-body text-xl font-bold text-[#1F1A17] leading-tight">
                {activeEvent.name}
              </h2>
              <p className="font-retro-body text-xs text-[#4D433C] mt-1">
                Editing core event record and notes.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {hasUnsavedChanges ? (
                <Badge variant="default" font="mono">
                  Unsaved changes
                </Badge>
              ) : (
                <Badge variant="outline" font="mono">
                  {saveSuccess ? 'Saved' : 'Up to date'}
                </Badge>
              )}
              <Badge
                variant={activeEvent.feasibility_status === 'feasible' ? 'success' : 'destructive'}
                font="mono"
              >
                Constraints: {activeEvent.feasibility_status}
              </Badge>
            </div>
          </div>

          {saveSuccess && (
            <div
              role="status"
              className="bg-[#A8D5A2] px-4 py-3 font-retro-body text-sm font-semibold text-[#1F1A17]"
            >
              {saveSuccess}
            </div>
          )}

          {saveError && <ErrorState message={saveError} />}

          <form noValidate onSubmit={handleSave} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="settings-name"
                  className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                >
                  Event name
                </label>
                <Input
                  id="settings-name"
                  type="text"
                  value={formData.name}
                  disabled={saving}
                  onChange={(e) => handleFieldChange('name', e.target.value)}
                  hasError={Boolean(fieldErrors.name)}
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? 'settings-name-error' : undefined}
                />
                {fieldErrors.name && (
                  <p id="settings-name-error" role="alert" className="font-retro-body text-xs font-semibold text-[#D93A2B]">
                    {fieldErrors.name}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="settings-status"
                  className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                >
                  Status
                </label>
                <Select
                  id="settings-status"
                  value={formData.status}
                  disabled={saving}
                  onChange={(e) => handleFieldChange('status', e.target.value)}
                >
                  <option value="draft">Draft</option>
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="settings-date"
                  className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                >
                  Event date
                </label>
                <Input
                  id="settings-date"
                  type="date"
                  value={formData.event_date}
                  disabled={saving}
                  onChange={(e) => handleFieldChange('event_date', e.target.value)}
                  hasError={Boolean(fieldErrors.event_date)}
                  aria-invalid={Boolean(fieldErrors.event_date)}
                  aria-describedby={fieldErrors.event_date ? 'settings-date-error' : undefined}
                />
                {fieldErrors.event_date && (
                  <p id="settings-date-error" role="alert" className="font-retro-body text-xs font-semibold text-[#D93A2B]">
                    {fieldErrors.event_date}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="settings-location"
                  className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                >
                  Venue or location
                </label>
                <Input
                  id="settings-location"
                  type="text"
                  placeholder="Bengaluru"
                  value={formData.location}
                  disabled={saving}
                  onChange={(e) => handleFieldChange('location', e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="settings-guests"
                  className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                >
                  Expected guests
                </label>
                <Input
                  id="settings-guests"
                  type="number"
                  min="1"
                  step="1"
                  value={formData.guest_count}
                  disabled={saving}
                  onChange={(e) => handleFieldChange('guest_count', e.target.value)}
                  hasError={Boolean(fieldErrors.guest_count)}
                  aria-invalid={Boolean(fieldErrors.guest_count)}
                  aria-describedby={fieldErrors.guest_count ? 'settings-guests-error' : undefined}
                />
                {fieldErrors.guest_count && (
                  <p id="settings-guests-error" role="alert" className="font-retro-body text-xs font-semibold text-[#D93A2B]">
                    {fieldErrors.guest_count}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="settings-budget"
                    className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                  >
                    Total budget ceiling (INR ₹)
                  </label>
                  {Number.isFinite(parsedBudgetPreview) && parsedBudgetPreview > 0 && (
                    <span className="font-retro-body text-xs font-semibold text-[#4D433C]">
                      {formatINR(parsedBudgetPreview)}
                    </span>
                  )}
                </div>
                <Input
                  id="settings-budget"
                  type="number"
                  min="1"
                  value={formData.total_budget}
                  disabled={saving}
                  onChange={(e) => handleFieldChange('total_budget', e.target.value)}
                  hasError={Boolean(fieldErrors.total_budget)}
                  aria-invalid={Boolean(fieldErrors.total_budget)}
                  aria-describedby={fieldErrors.total_budget ? 'settings-budget-error' : undefined}
                />
                {fieldErrors.total_budget && (
                  <p id="settings-budget-error" role="alert" className="font-retro-body text-xs font-semibold text-[#D93A2B]">
                    {fieldErrors.total_budget}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-description"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Description
              </label>
              <Textarea
                id="settings-description"
                rows={2}
                value={formData.description}
                disabled={saving}
                onChange={(e) => handleFieldChange('description', e.target.value)}
                placeholder="High-level event scope or schedule format..."
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-preferences"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Planning notes
              </label>
              <Textarea
                id="settings-preferences"
                rows={2}
                value={formData.preferences}
                disabled={saving}
                onChange={(e) => handleFieldChange('preferences', e.target.value)}
                placeholder="Vegetarian menu, sound curfew, accessibility or vendor constraints..."
              />
            </div>

            <div className="pt-4 border-t-2 border-[#1F1A17] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="font-retro-body text-xs text-[#4D433C] leading-relaxed">
                Saving updates event details in the database, but does not re-plan budget allocations or task due dates. Use{' '}
                <button
                  type="button"
                  onClick={() => navigate('/workspace')}
                  className="font-retro-mono font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] cursor-pointer"
                >
                  AI Workspace
                </button>{' '}
                to recalculate categories or schedules.
              </p>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {hasUnsavedChanges && (
                  <Button type="button" variant="outline" disabled={saving} onClick={handleResetChanges}>
                    Discard changes
                  </Button>
                )}
                <Button type="submit" disabled={saving || !hasUnsavedChanges}>
                  {saving ? 'Saving...' : 'Save event settings'}
                </Button>
              </div>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
