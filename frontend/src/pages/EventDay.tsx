import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Phone,
  Plus,
  Radio,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import api from '../api/client';
import type {
  CommandCenterResponse,
  EmergencyCategory,
  EventDayAssistantResponse,
  RunOfShowItem,
  ScheduleItemStatus,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '../api/types';
import { useApp } from '../context/AppContext';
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

type EventDayTab = 'command' | 'schedule' | 'checklist' | 'assistant' | 'emergency';

const SCHEDULE_STATUS_OPTIONS: { value: ScheduleItemStatus; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'delayed', label: 'Delayed' },
];

const EMERGENCY_CATEGORY_OPTIONS: { value: EmergencyCategory; label: string }[] = [
  { value: 'backup_vendor', label: 'Backup Vendor' },
  { value: 'power_av', label: 'Power & AV' },
  { value: 'weather', label: 'Weather' },
  { value: 'medical_security', label: 'Medical & Security' },
  { value: 'escalation', label: 'Escalation Chain' },
  { value: 'other', label: 'Other' },
];

const ASSISTANT_PROMPTS = [
  'Primary caterer is delayed by 45 minutes. What should we do?',
  'There is a sudden rain forecast before guest arrival.',
  'How can we resolve our current schedule conflicts without cutting key milestones?',
];

function toTelHref(phone?: string | null): string | null {
  if (!phone) return null;
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : null;
}

function toSafeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

function scheduleBadgeVariant(status: string): 'success' | 'default' | 'destructive' | 'outline' {
  if (status === 'completed') return 'success';
  if (status === 'in_progress') return 'default';
  if (status === 'delayed') return 'destructive';
  return 'outline';
}

export default function EventDay() {
  const { activeEvent, activeEventId, refreshActiveEvent } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<EventDayTab>('command');
  const [commandCenter, setCommandCenter] = useState<CommandCenterResponse | null>(null);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Run-of-Show form state
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [slotTitle, setSlotTitle] = useState('');
  const [slotStart, setSlotStart] = useState('09:00');
  const [slotEnd, setSlotEnd] = useState('10:00');
  const [slotOwner, setSlotOwner] = useState('');
  const [slotStatus, setSlotStatus] = useState<ScheduleItemStatus>('pending');
  const [slotDependsOn, setSlotDependsOn] = useState('');
  const [slotNotes, setSlotNotes] = useState('');
  const [slotSaving, setSlotSaving] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);

  // Live Checklist quick-add state
  const [quickTaskName, setQuickTaskName] = useState('');
  const [quickTaskOwner, setQuickTaskOwner] = useState('');
  const [quickTaskPriority, setQuickTaskPriority] = useState<TaskPriority>('high');
  const [addingTask, setAddingTask] = useState(false);
  const [ownerDrafts, setOwnerDrafts] = useState<Record<string, string>>({});

  // AI Assistant state
  const [question, setQuestion] = useState('');
  const [askingAi, setAskingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiReply, setAiReply] = useState<EventDayAssistantResponse | null>(null);

  // Emergency plan form state
  const [emCategory, setEmCategory] = useState<EmergencyCategory>('backup_vendor');
  const [emTitle, setEmTitle] = useState('');
  const [emContactName, setEmContactName] = useState('');
  const [emContactPhone, setEmContactPhone] = useState('');
  const [emActionPlan, setEmActionPlan] = useState('');
  const [emSaving, setEmSaving] = useState(false);
  const [emError, setEmError] = useState<string | null>(null);

  const loadEventDayData = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [ccData, taskData] = await Promise.all([
        api.getCommandCenter(activeEventId),
        api.listTasks(activeEventId),
      ]);
      setCommandCenter(ccData);
      setTasks(taskData);
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load Event-Day workspace.');
    } finally {
      setLoading(false);
    }
  }, [activeEventId]);

  useEffect(() => {
    loadEventDayData();
  }, [loadEventDayData]);

  const unreadNotifications = useMemo(
    () => (commandCenter?.notifications || []).filter((n) => !n.is_read).length,
    [commandCenter]
  );

  const resetScheduleForm = () => {
    setEditingSlotId(null);
    setSlotTitle('');
    setSlotStart('09:00');
    setSlotEnd('10:00');
    setSlotOwner('');
    setSlotStatus('pending');
    setSlotDependsOn('');
    setSlotNotes('');
    setSlotError(null);
  };

  const handleEditSlot = (item: RunOfShowItem) => {
    setEditingSlotId(item.id);
    setSlotTitle(item.title);
    setSlotStart(item.start_time);
    setSlotEnd(item.end_time);
    setSlotOwner(item.responsible_person || '');
    setSlotStatus(item.status);
    setSlotDependsOn(item.depends_on_item_id || '');
    setSlotNotes(item.notes || '');
    setSlotError(null);
    setActiveTab('schedule');
  };

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEventId || slotSaving) return;
    if (!slotTitle.trim()) {
      setSlotError('Enter a schedule item title.');
      return;
    }
    if (slotEnd <= slotStart) {
      setSlotError('End time must be later than start time.');
      return;
    }

    setSlotSaving(true);
    setSlotError(null);
    try {
      const payload = {
        title: slotTitle.trim(),
        start_time: slotStart,
        end_time: slotEnd,
        responsible_person: slotOwner.trim() || undefined,
        status: slotStatus,
        depends_on_item_id: slotDependsOn || undefined,
        notes: slotNotes.trim() || undefined,
      };
      if (editingSlotId) {
        await api.updateScheduleItem(activeEventId, editingSlotId, payload);
        showToast('Schedule item updated.', 'success');
      } else {
        await api.createScheduleItem(activeEventId, payload);
        showToast('Schedule item added.', 'success');
      }
      resetScheduleForm();
      await loadEventDayData();
    } catch (err: unknown) {
      setSlotError(err instanceof Error ? err.message : 'Failed to save schedule item.');
    } finally {
      setSlotSaving(false);
    }
  };

  const handleScheduleStatusChange = async (item: RunOfShowItem, nextStatus: ScheduleItemStatus) => {
    if (!activeEventId) return;
    try {
      await api.updateScheduleItem(activeEventId, item.id, { status: nextStatus });
      await loadEventDayData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    }
  };

  const handleDeleteSlot = async (itemId: string) => {
    if (!activeEventId) return;
    try {
      await api.deleteScheduleItem(activeEventId, itemId);
      if (editingSlotId === itemId) resetScheduleForm();
      showToast('Schedule item removed.', 'success');
      await loadEventDayData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to remove schedule item.', 'error');
    }
  };

  const handleToggleChecklistTask = async (task: TaskItem) => {
    if (!activeEventId) return;
    const nextStatus: TaskStatus = task.status === 'completed' ? 'pending' : 'completed';
    try {
      await api.updateTaskStatus(activeEventId, task.id, nextStatus);
      await Promise.all([loadEventDayData(), refreshActiveEvent()]);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to update task.', 'error');
    }
  };

  const handleSaveTaskOwner = async (task: TaskItem) => {
    if (!activeEventId) return;
    const owner = (ownerDrafts[task.id] ?? task.assigned_to ?? '').trim();
    try {
      await api.updateTask(activeEventId, task.id, { assigned_to: owner || null });
      showToast('Task owner updated.', 'success');
      await loadEventDayData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to assign owner.', 'error');
    }
  };

  const handleQuickAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEventId || addingTask || !quickTaskName.trim()) return;
    setAddingTask(true);
    try {
      await api.createTask(activeEventId, {
        name: quickTaskName.trim(),
        priority: quickTaskPriority,
        assigned_to: quickTaskOwner.trim() || undefined,
        due_date: activeEvent?.event_date || undefined,
      });
      setQuickTaskName('');
      setQuickTaskOwner('');
      showToast('Last-minute task added to checklist.', 'success');
      await Promise.all([loadEventDayData(), refreshActiveEvent()]);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to add task.', 'error');
    } finally {
      setAddingTask(false);
    }
  };

  const runAssistantQuery = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!activeEventId || !trimmed || askingAi) return;
    setAskingAi(true);
    setAiError(null);
    setQuestion(trimmed);
    try {
      const resp = await api.askEventDayAssistant(activeEventId, trimmed);
      setAiReply(resp);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setAskingAi(false);
    }
  };

  const handleMarkNotificationRead = async (notifId: string) => {
    if (!activeEventId) return;
    try {
      await api.markNotificationRead(activeEventId, notifId);
      await loadEventDayData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not update notification.', 'error');
    }
  };

  const handleMarkAllRead = async () => {
    if (!activeEventId) return;
    try {
      await api.markAllNotificationsRead(activeEventId);
      await loadEventDayData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not mark notifications read.', 'error');
    }
  };

  const handleSeedEmergencyDefaults = async () => {
    if (!activeEventId || emSaving) return;
    setEmSaving(true);
    setEmError(null);
    try {
      await api.seedEmergencyDefaults(activeEventId);
      showToast('Loaded starter contingency procedures.', 'success');
      await loadEventDayData();
    } catch (err: unknown) {
      setEmError(err instanceof Error ? err.message : 'Failed to load default contingencies.');
    } finally {
      setEmSaving(false);
    }
  };

  const handleAddEmergencyItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEventId || emSaving) return;
    if (!emTitle.trim() || !emActionPlan.trim()) {
      setEmError('Provide both a title and action plan.');
      return;
    }
    setEmSaving(true);
    setEmError(null);
    try {
      await api.createEmergencyItem(activeEventId, {
        category: emCategory,
        title: emTitle.trim(),
        contact_name: emContactName.trim() || undefined,
        contact_phone: emContactPhone.trim() || undefined,
        action_plan: emActionPlan.trim(),
      });
      setEmTitle('');
      setEmContactName('');
      setEmContactPhone('');
      setEmActionPlan('');
      showToast('Emergency plan item saved.', 'success');
      await loadEventDayData();
    } catch (err: unknown) {
      setEmError(err instanceof Error ? err.message : 'Failed to save emergency item.');
    } finally {
      setEmSaving(false);
    }
  };

  const handleDeleteEmergencyItem = async (itemId: string) => {
    if (!activeEventId) return;
    try {
      await api.deleteEmergencyItem(activeEventId, itemId);
      await loadEventDayData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not delete emergency item.', 'error');
    }
  };

  if (!activeEventId || !activeEvent) {
    return (
      <div className={`${APP_CONTAINER_CLASS} py-6 space-y-6`}>
        <PageHeader
          title="Event-Day Assistant"
          subtitle="Real-time command center, hourly run-of-show, live checklist, alerts, and contingency plans."
        />
        <EmptyState
          title="No active event selected"
          description="Select or create an event first to open the Event-Day Command Center."
          action={
            <Button type="button" onClick={() => navigate('/planner')}>
              <CalendarPlus size={14} aria-hidden="true" />
              Create Event
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className={`${APP_CONTAINER_CLASS} py-6 space-y-6`}>
      <PageHeader
        title="Event-Day Assistant"
        subtitle={`${activeEvent.name} • ${activeEvent.event_date} • ${activeEvent.location}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {commandCenter && (
              <Badge
                variant={commandCenter.countdown.phase_label === 'Event Day' ? 'success' : 'secondary'}
                font="mono"
              >
                {commandCenter.countdown.phase_label === 'Event Day'
                  ? 'LIVE: EVENT DAY'
                  : commandCenter.countdown.days_remaining > 0
                    ? `T-${commandCenter.countdown.days_remaining} DAYS`
                    : `${Math.abs(commandCenter.countdown.days_remaining)}D AGO`}
              </Badge>
            )}
            <Button type="button" variant="outline" size="sm" onClick={() => setActiveTab('emergency')}>
              <Bell size={13} aria-hidden="true" />
              Alerts ({unreadNotifications})
            </Button>
          </div>
        }
      />

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Event-Day views">
        {(
          [
            { id: 'command', label: 'Command Center' },
            { id: 'schedule', label: 'Hourly Run-of-Show' },
            { id: 'checklist', label: 'Live Checklist' },
            { id: 'assistant', label: 'AI Day Assistant' },
            { id: 'emergency', label: `Alerts & Emergency (${unreadNotifications})` },
          ] as { id: EventDayTab; label: string }[]
        ).map((tab) => (
          <Button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            variant={activeTab === tab.id ? 'default' : 'outline'}
            size="sm"
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {loadError && <ErrorState message={loadError} onRetry={loadEventDayData} />}
      {loading && !commandCenter && <LoadingState message="Loading Event-Day command center..." />}

      {/* TAB 1: COMMAND CENTER */}
      {activeTab === 'command' && commandCenter && (
        <div className="space-y-6">
          {commandCenter.conflicts.length > 0 && (
            <div className="p-4 border-2 border-[#1F1A17] bg-[#FF6B35]/20 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={18} className="shrink-0 mt-0.5 text-[#D93A2B]" aria-hidden="true" />
                <div>
                  <span className="font-retro-mono text-xs font-bold uppercase text-[#1F1A17] block">
                    {commandCenter.conflicts.length} Run-of-Show conflict(s) detected
                  </span>
                  <p className="font-retro-body text-xs text-[#1F1A17] mt-0.5">
                    {commandCenter.conflicts[0].message}
                  </p>
                </div>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => setActiveTab('schedule')}>
                Resolve in Run-of-Show
              </Button>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-4 space-y-1">
              <span className="font-retro-mono text-[11px] uppercase text-[#4D433C]">Countdown</span>
              <p className="font-pixel text-[24px] font-bold text-[#1F1A17] leading-none">
                {commandCenter.countdown.phase_label === 'Event Day'
                  ? 'Today'
                  : commandCenter.countdown.days_remaining > 0
                    ? `${commandCenter.countdown.days_remaining} days`
                    : `${Math.abs(commandCenter.countdown.days_remaining)}d past`}
              </p>
              <span className="font-retro-mono text-xs text-[#4D433C] block">
                Status: {commandCenter.event_status}
              </span>
            </Card>

            <Card className="p-4 space-y-1">
              <span className="font-retro-mono text-[11px] uppercase text-[#4D433C]">Tasks</span>
              <p className="font-pixel text-[24px] font-bold text-[#1F1A17] leading-none">
                {commandCenter.task_stats.completed}/{commandCenter.task_stats.total} done
              </p>
              <span className="font-retro-mono text-xs text-[#D93A2B] block">
                {commandCenter.task_stats.overdue_or_delayed} overdue/delayed • {commandCenter.task_stats.pending} pending
              </span>
            </Card>

            <Card className="p-4 space-y-1">
              <span className="font-retro-mono text-[11px] uppercase text-[#4D433C]">Budget Remaining</span>
              <p className="font-pixel text-[24px] font-bold text-[#1F1A17] leading-none">
                {formatINR(commandCenter.budget.remaining_budget)}
              </p>
              <span className="font-retro-mono text-xs text-[#4D433C] block">
                Spent {formatINR(commandCenter.budget.total_spent)} of {formatINR(commandCenter.budget.total_budget)}
              </span>
            </Card>

            <Card className="p-4 space-y-1">
              <span className="font-retro-mono text-[11px] uppercase text-[#4D433C]">Run-of-Show</span>
              <p className="font-pixel text-[24px] font-bold text-[#1F1A17] leading-none">
                {commandCenter.schedule.length} slots
              </p>
              <span className="font-retro-mono text-xs text-[#4D433C] block">
                {unreadNotifications} unread alert(s)
              </span>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Today's Schedule Snapshot */}
            <Card className="lg:col-span-7 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
                <h2 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                  Today&apos;s Run-of-Show
                </h2>
                <Button type="button" size="sm" variant="outline" onClick={() => setActiveTab('schedule')}>
                  Manage schedule
                </Button>
              </div>
              {commandCenter.schedule.length === 0 ? (
                <p className="font-retro-body text-sm text-[#4D433C]">
                  No hourly slots added yet. Switch to Hourly Run-of-Show to build today&apos;s timed schedule.
                </p>
              ) : (
                <ul className="space-y-2">
                  {commandCenter.schedule.slice(0, 6).map((item) => (
                    <li
                      key={item.id}
                      className="p-3 border-2 border-[#1F1A17] bg-[#F3E9D7] flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-retro-mono text-xs font-bold text-[#1F1A17] mr-2">
                          {item.start_time}–{item.end_time}
                        </span>
                        <span className="font-retro-body text-sm font-bold text-[#1F1A17]">
                          {item.title}
                        </span>
                        {item.responsible_person && (
                          <span className="font-retro-mono text-[11px] text-[#4D433C] block">
                            Owner: {item.responsible_person}
                          </span>
                        )}
                      </div>
                      <Badge variant={scheduleBadgeVariant(item.status)} font="mono">
                        {item.status.replace('_', ' ')}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Important Vendor Contacts */}
            <Card className="lg:col-span-5 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
                <h2 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                  Vendor Contacts ({commandCenter.vendor_contacts.length})
                </h2>
                <Button type="button" size="sm" variant="outline" onClick={() => navigate('/vendors')}>
                  Open Vendors
                </Button>
              </div>
              {commandCenter.vendor_contacts.length === 0 ? (
                <p className="font-retro-body text-sm text-[#4D433C]">
                  No vendors linked yet. Add confirmed or backup suppliers on the Vendors page.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {commandCenter.vendor_contacts.map((v) => {
                    const tel = toTelHref(v.contact_phone);
                    const web = toSafeHttpUrl(v.website_uri);
                    const maps = toSafeHttpUrl(v.google_maps_uri);
                    return (
                      <li key={v.id} className="p-3 border-2 border-[#1F1A17] bg-[#F3E9D7] space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-retro-body text-sm font-bold text-[#1F1A17] truncate">
                            {v.name}
                          </span>
                          <Badge variant="outline" font="mono">{v.category}</Badge>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-retro-mono text-[11px]">
                          {tel && v.contact_phone ? (
                            <a href={tel} className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]">
                              <Phone size={11} aria-hidden="true" />
                              {v.contact_phone}
                            </a>
                          ) : (
                            <span className="text-[#4D433C]">Phone number unavailable</span>
                          )}
                          {web && (
                            <a href={web} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]">
                              <Globe size={11} aria-hidden="true" />
                              Website
                            </a>
                          )}
                          {maps && (
                            <a href={maps} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]">
                              Maps
                              <ExternalLink size={11} aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: HOURLY RUN-OF-SHOW */}
      {activeTab === 'schedule' && commandCenter && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Card className="lg:col-span-5 p-5 space-y-4">
            <h2 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
              {editingSlotId ? 'Edit schedule slot' : 'Add hourly slot'}
            </h2>
            {slotError && <ErrorState message={slotError} />}
            <form onSubmit={handleScheduleSubmit} className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="slot-title" className="block font-retro-mono text-[11px] font-bold uppercase">
                  Activity / cue
                </label>
                <Input
                  id="slot-title"
                  placeholder="e.g., Sound check & mic test"
                  value={slotTitle}
                  disabled={slotSaving}
                  onChange={(e) => setSlotTitle(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="slot-start" className="block font-retro-mono text-[11px] font-bold uppercase">
                    Start time
                  </label>
                  <Input id="slot-start" type="time" value={slotStart} onChange={(e) => setSlotStart(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label htmlFor="slot-end" className="block font-retro-mono text-[11px] font-bold uppercase">
                    End time
                  </label>
                  <Input id="slot-end" type="time" value={slotEnd} onChange={(e) => setSlotEnd(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="slot-owner" className="block font-retro-mono text-[11px] font-bold uppercase">
                    Responsible person
                  </label>
                  <Input
                    id="slot-owner"
                    placeholder="Coordinator / vendor lead"
                    value={slotOwner}
                    onChange={(e) => setSlotOwner(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="slot-status" className="block font-retro-mono text-[11px] font-bold uppercase">
                    Status
                  </label>
                  <Select id="slot-status" value={slotStatus} onChange={(e) => setSlotStatus(e.target.value as ScheduleItemStatus)}>
                    {SCHEDULE_STATUS_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor="slot-dep" className="block font-retro-mono text-[11px] font-bold uppercase">
                  Depends on earlier slot
                </label>
                <Select id="slot-dep" value={slotDependsOn} onChange={(e) => setSlotDependsOn(e.target.value)}>
                  <option value="">None</option>
                  {commandCenter.schedule
                    .filter((s) => s.id !== editingSlotId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.start_time}-{s.end_time} · {s.title}
                      </option>
                    ))}
                </Select>
              </div>
              <div className="space-y-1">
                <label htmlFor="slot-notes" className="block font-retro-mono text-[11px] font-bold uppercase">
                  Cue notes
                </label>
                <Textarea id="slot-notes" rows={2} value={slotNotes} onChange={(e) => setSlotNotes(e.target.value)} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={slotSaving}>
                  {slotSaving ? 'Saving...' : editingSlotId ? 'Update slot' : 'Add to Run-of-Show'}
                </Button>
                {editingSlotId && (
                  <Button type="button" variant="outline" onClick={resetScheduleForm}>
                    Cancel edit
                  </Button>
                )}
              </div>
            </form>
          </Card>

          <Card className="lg:col-span-7 p-5 space-y-4">
            <div className="pb-3 border-b-2 border-[#1F1A17] flex items-center justify-between gap-2">
              <h2 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                Run-of-Show Timeline ({commandCenter.schedule.length})
              </h2>
              <Clock size={16} aria-hidden="true" />
            </div>
            {commandCenter.schedule.length === 0 ? (
              <EmptyState
                title="No schedule slots yet"
                description="Add hourly cues on the left to coordinate stage setup, arrivals, catering, and wrap-up."
              />
            ) : (
              <ul className="space-y-3">
                {commandCenter.schedule.map((item) => (
                  <li key={item.id} className="p-3.5 border-2 border-[#1F1A17] bg-[#F3E9D7] space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span className="font-retro-mono text-xs font-bold text-[#1F1A17] mr-2">
                          {item.start_time} – {item.end_time}
                        </span>
                        <span className="font-retro-body text-sm font-bold text-[#1F1A17]">
                          {item.title}
                        </span>
                        {item.responsible_person && (
                          <span className="font-retro-mono text-[11px] text-[#4D433C] block">
                            Responsible: {item.responsible_person}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Select
                          aria-label={`Status for ${item.title}`}
                          value={item.status}
                          onChange={(e) => handleScheduleStatusChange(item, e.target.value as ScheduleItemStatus)}
                          className="py-1 text-xs"
                        >
                          {SCHEDULE_STATUS_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>{o.label}</option>
                          ))}
                        </Select>
                        <Button type="button" size="sm" variant="outline" onClick={() => handleEditSlot(item)}>
                          Edit
                        </Button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSlot(item.id)}
                          aria-label={`Delete ${item.title}`}
                          className="p-1.5 border-2 border-[#1F1A17] bg-[#FBF5E9] hover:bg-[#D93A2B] hover:text-white cursor-pointer"
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    {item.has_conflict && item.conflict_reason && (
                      <div className="p-2 border-2 border-[#D93A2B] bg-[#D93A2B]/10 font-retro-mono text-[11px] text-[#D93A2B]">
                        Conflict: {item.conflict_reason}
                      </div>
                    )}
                    {item.notes && <p className="font-retro-body text-xs text-[#4D433C]">{item.notes}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* TAB 3: LIVE CHECKLIST */}
      {activeTab === 'checklist' && (
        <div className="space-y-5">
          <Card className="p-5 space-y-3">
            <h2 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
              Add last-minute task
            </h2>
            <form onSubmit={handleQuickAddTask} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-5 space-y-1">
                <label htmlFor="quick-task-name" className="block font-retro-mono text-[11px] font-bold uppercase">
                  Task
                </label>
                <Input
                  id="quick-task-name"
                  placeholder="e.g., Arrange extra extension cords at Stage Left"
                  value={quickTaskName}
                  onChange={(e) => setQuickTaskName(e.target.value)}
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="quick-task-owner" className="block font-retro-mono text-[11px] font-bold uppercase">
                  Assign to
                </label>
                <Input
                  id="quick-task-owner"
                  placeholder="Team member"
                  value={quickTaskOwner}
                  onChange={(e) => setQuickTaskOwner(e.target.value)}
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="quick-task-prio" className="block font-retro-mono text-[11px] font-bold uppercase">
                  Priority
                </label>
                <Select
                  id="quick-task-prio"
                  value={quickTaskPriority}
                  onChange={(e) => setQuickTaskPriority(e.target.value as TaskPriority)}
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={addingTask || !quickTaskName.trim()} className="w-full">
                  <Plus size={14} aria-hidden="true" />
                  Add
                </Button>
              </div>
            </form>
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
              Event-Day Checklist ({tasks.length})
            </h2>
            {tasks.length === 0 ? (
              <EmptyState title="No tasks in checklist" description="Add a last-minute task above to track live completion." />
            ) : (
              <ul className="space-y-2.5">
                {tasks.map((task) => {
                  const isOverdue = task.status === 'overdue' || task.status === 'blocked';
                  const ownerVal = ownerDrafts[task.id] ?? task.assigned_to ?? '';
                  return (
                    <li
                      key={task.id}
                      className={`p-3 border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isOverdue ? 'border-[#D93A2B] bg-[#D93A2B]/10' : 'border-[#1F1A17] bg-[#F3E9D7]'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          id={`chk-${task.id}`}
                          type="checkbox"
                          checked={task.status === 'completed'}
                          onChange={() => handleToggleChecklistTask(task)}
                          className="mt-1 h-4 w-4 accent-[#FF6B35] cursor-pointer"
                        />
                        <div className="min-w-0">
                          <label
                            htmlFor={`chk-${task.id}`}
                            className={`font-retro-body text-sm font-bold cursor-pointer ${
                              task.status === 'completed' ? 'line-through text-[#4D433C]' : 'text-[#1F1A17]'
                            }`}
                          >
                            {task.name}
                          </label>
                          <div className="flex flex-wrap items-center gap-2 mt-1 font-retro-mono text-[11px]">
                            <Badge variant={isOverdue ? 'destructive' : task.status === 'completed' ? 'success' : 'outline'} font="mono">
                              {task.status}
                            </Badge>
                            <span className="text-[#4D433C]">Priority: {task.priority}</span>
                            {task.due_date && <span className="text-[#4D433C]">Due: {task.due_date}</span>}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <Input
                          aria-label={`Assign owner for ${task.name}`}
                          placeholder="Assignee"
                          value={ownerVal}
                          onChange={(e) =>
                            setOwnerDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))
                          }
                          className="w-36 py-1 text-xs"
                        />
                        <Button type="button" size="sm" variant="outline" onClick={() => handleSaveTaskOwner(task)}>
                          Assign
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}

      {/* TAB 4: AI EVENT-DAY ASSISTANT */}
      {activeTab === 'assistant' && (
        <div className="space-y-5">
          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Radio size={18} aria-hidden="true" />
              <h2 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                AI Event-Day Troubleshooting
              </h2>
            </div>
            <p className="font-retro-body text-sm text-[#4D433C]">
              Ask about vendor cancellations, schedule delays, power/AV backups, or budget trade-offs. Advice uses your real saved event data and never invents vendor availability.
            </p>

            <div className="flex flex-wrap gap-2">
              {ASSISTANT_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={askingAi}
                  onClick={() => runAssistantQuery(p)}
                  className="px-3 py-1.5 border-2 border-[#1F1A17] bg-[#F3E9D7] hover:bg-[#EADEC9] font-retro-body text-xs text-[#1F1A17] cursor-pointer text-left"
                >
                  {p}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAssistantQuery(question);
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <Input
                aria-label="Ask the Event-Day assistant"
                placeholder="Describe an issue happening right now..."
                value={question}
                disabled={askingAi}
                onChange={(e) => setQuestion(e.target.value)}
              />
              <Button type="submit" disabled={askingAi || !question.trim()}>
                <Send size={14} aria-hidden="true" />
                {askingAi ? 'Thinking...' : 'Ask assistant'}
              </Button>
            </form>

            {aiError && <ErrorState message={aiError} />}

            {aiReply && (
              <div className="p-4 border-2 border-[#1F1A17] bg-[#F3E9D7] space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={aiReply.used_ai ? 'success' : 'secondary'} font="mono">
                    {aiReply.used_ai ? 'Live Groq AI' : 'Deterministic fallback'}
                  </Badge>
                  {aiReply.fallback_reason && (
                    <span className="font-retro-mono text-[11px] text-[#4D433C]">
                      {aiReply.fallback_reason}
                    </span>
                  )}
                </div>
                <p className="font-retro-body text-sm text-[#1F1A17] leading-relaxed">{aiReply.answer}</p>
                {aiReply.recommended_actions.length > 0 && (
                  <div className="space-y-1">
                    <span className="font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17] block">
                      Recommended next actions
                    </span>
                    <ul className="list-disc pl-5 space-y-1 font-retro-body text-xs text-[#1F1A17]">
                      {aiReply.recommended_actions.map((act, i) => (
                        <li key={i}>{act}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {aiReply.referenced_facts.length > 0 && (
                  <div className="pt-2 border-t border-[#1F1A17]/20 font-retro-mono text-[11px] text-[#4D433C]">
                    Grounded in event data: {aiReply.referenced_facts.join(' | ')}
                  </div>
                )}
                <p className="font-retro-mono text-[11px] text-[#4D433C]">{aiReply.caution_notice}</p>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 5: ALERTS & EMERGENCY PLANNING */}
      {activeTab === 'emergency' && commandCenter && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Notifications Feed */}
          <Card className="lg:col-span-5 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
              <h2 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                Notifications ({unreadNotifications} unread)
              </h2>
              {unreadNotifications > 0 && (
                <Button type="button" size="sm" variant="outline" onClick={handleMarkAllRead}>
                  Mark all read
                </Button>
              )}
            </div>
            {commandCenter.notifications.length === 0 ? (
              <p className="font-retro-body text-sm text-[#4D433C]">
                No alerts right now. Overdue tasks, schedule conflicts, and event-day cues appear here automatically.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {commandCenter.notifications.map((n) => (
                  <li
                    key={n.id}
                    className={`p-3 border-2 border-[#1F1A17] space-y-1 ${
                      n.is_read ? 'bg-[#F3E9D7]/60 opacity-75' : 'bg-[#F3E9D7]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge
                        variant={n.severity === 'critical' ? 'destructive' : n.severity === 'warning' ? 'default' : 'outline'}
                        font="mono"
                      >
                        {n.category.replace('_', ' ')}
                      </Badge>
                      <span className="font-retro-mono text-[10px] uppercase text-[#4D433C]">
                        {n.channel}
                      </span>
                    </div>
                    <p className="font-retro-body text-xs font-bold text-[#1F1A17]">{n.title}</p>
                    <p className="font-retro-body text-xs text-[#4D433C]">{n.message}</p>
                    {!n.is_read && (
                      <button
                        type="button"
                        onClick={() => handleMarkNotificationRead(n.id)}
                        className="inline-flex items-center gap-1 font-retro-mono text-[11px] font-bold text-[#1F1A17] underline cursor-pointer"
                      >
                        <CheckCircle2 size={11} aria-hidden="true" />
                        Mark read
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Emergency Contingency Planning */}
          <Card className="lg:col-span-7 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
              <div className="flex items-center gap-2">
                <ShieldAlert size={18} aria-hidden="true" />
                <h2 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                  Emergency &amp; Contingency Plans
                </h2>
              </div>
              <Button type="button" size="sm" variant="outline" disabled={emSaving} onClick={handleSeedEmergencyDefaults}>
                Load starter contingency plans
              </Button>
            </div>

            {emError && <ErrorState message={emError} />}

            <form onSubmit={handleAddEmergencyItem} className="p-3.5 border-2 border-[#1F1A17] bg-[#F3E9D7] space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="em-cat" className="block font-retro-mono text-[11px] font-bold uppercase">
                    Category
                  </label>
                  <Select id="em-cat" value={emCategory} onChange={(e) => setEmCategory(e.target.value as EmergencyCategory)}>
                    {EMERGENCY_CATEGORY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="em-title" className="block font-retro-mono text-[11px] font-bold uppercase">
                    Title / backup vendor
                  </label>
                  <Input
                    id="em-title"
                    placeholder="e.g., Backup Generator Supplier"
                    value={emTitle}
                    onChange={(e) => setEmTitle(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="em-cname" className="block font-retro-mono text-[11px] font-bold uppercase">
                    Contact person
                  </label>
                  <Input id="em-cname" value={emContactName} onChange={(e) => setEmContactName(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <label htmlFor="em-cphone" className="block font-retro-mono text-[11px] font-bold uppercase">
                    Phone number
                  </label>
                  <Input id="em-cphone" value={emContactPhone} onChange={(e) => setEmContactPhone(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor="em-plan" className="block font-retro-mono text-[11px] font-bold uppercase">
                  Action plan
                </label>
                <Textarea
                  id="em-plan"
                  rows={2}
                  placeholder="Step-by-step trigger and escalation instructions..."
                  value={emActionPlan}
                  onChange={(e) => setEmActionPlan(e.target.value)}
                />
              </div>
              <Button type="submit" size="sm" disabled={emSaving}>
                <Plus size={13} aria-hidden="true" />
                Save contingency item
              </Button>
            </form>

            {commandCenter.emergency_items.length === 0 ? (
              <p className="font-retro-body text-sm text-[#4D433C]">
                No emergency plans saved yet. Click &quot;Load starter contingency plans&quot; or add a backup vendor above.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {commandCenter.emergency_items.map((item) => {
                  const tel = toTelHref(item.contact_phone);
                  return (
                    <li key={item.id} className="p-3.5 border-2 border-[#1F1A17] bg-[#FBF5E9] space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary" font="mono">
                            {item.category.replace('_', ' ')}
                          </Badge>
                          <span className="font-retro-body text-sm font-bold text-[#1F1A17]">
                            {item.title}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteEmergencyItem(item.id)}
                          aria-label={`Delete ${item.title}`}
                          className="p-1 border-2 border-[#1F1A17] bg-[#F3E9D7] hover:bg-[#D93A2B] hover:text-white cursor-pointer"
                        >
                          <Trash2 size={12} aria-hidden="true" />
                        </button>
                      </div>
                      {(item.contact_name || item.contact_phone) && (
                        <div className="flex flex-wrap items-center gap-x-3 font-retro-mono text-[11px] text-[#4D433C]">
                          {item.contact_name && <span>Contact: {item.contact_name}</span>}
                          {tel && item.contact_phone && (
                            <a href={tel} className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]">
                              <Phone size={11} aria-hidden="true" />
                              {item.contact_phone}
                            </a>
                          )}
                        </div>
                      )}
                      <p className="font-retro-body text-xs text-[#1F1A17] whitespace-pre-line">
                        {item.action_plan}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
