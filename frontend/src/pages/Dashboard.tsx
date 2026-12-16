import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { EventPlanDetails, RiskItem, TaskStatus } from '../api/types';
import api from '../api/client';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Progress } from '@/components/ui/8bit/progress';
import { PageHeader } from '@/components/app/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/app/StateNotice';
import { useToast } from '@/components/app/ToastContext';
import { APP_CONTAINER_CLASS } from '../data/landingContent';
import { formatINR, formatDate } from '../utils/format';

function getEventThumbImage(eventType: string, eventName: string): string {
  const type = (eventType || '').toLowerCase();
  const name = (eventName || '').toLowerCase();

  if (type.includes('wedding') || name.includes('wedding') || name.includes('marriage')) {
    return '/landing/wedding.jpg';
  }
  if (type.includes('birthday') || name.includes('birthday') || name.includes('party')) {
    return '/landing/birthday.jpg';
  }
  if (
    type.includes('corporate') ||
    type.includes('conference') ||
    name.includes('tech') ||
    name.includes('summit') ||
    name.includes('business')
  ) {
    return '/landing/corporate.jpg';
  }
  if (
    type.includes('fest') ||
    type.includes('festival') ||
    type.includes('celebration') ||
    type.includes('concert') ||
    type.includes('college')
  ) {
    return '/landing/festival.jpg';
  }
  return '/landing/wedding.jpg';
}

interface UniqueRiskEntry {
  key: string;
  title: string;
  description: string;
  mitigation?: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
}

const SEVERITY_ORDER: Record<string, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

function normalizeSeverity(raw: string): UniqueRiskEntry['severity'] {
  const s = (raw || '').toLowerCase();
  if (s === 'critical') return 'critical';
  if (s === 'high') return 'high';
  if (s === 'medium') return 'medium';
  return 'low';
}

function severityBadgeVariant(severity: UniqueRiskEntry['severity']) {
  if (severity === 'critical' || severity === 'high') return 'destructive' as const;
  if (severity === 'medium') return 'default' as const;
  return 'outline' as const;
}

export default function Dashboard() {
  const { activeEvent, activeEventId, events, setActiveEventId, refreshActiveEvent } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [budgetData, setBudgetData] = useState<any>(null);
  const [tasks, setTasks] = useState<any[]>([]);
  const [vendors, setVendors] = useState<any[]>([]);
  const [activities, setActivities] = useState<any[]>([]);
  const [planDetails, setPlanDetails] = useState<EventPlanDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [calendarDate, setCalendarDate] = useState<Date>(() => new Date());

  const loadData = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [b, t, v, pd, act] = await Promise.all([
        api.getBudget(activeEventId),
        api.listTasks(activeEventId),
        api.listVendors(activeEventId),
        api.getPlanDetails(activeEventId).catch(() => null),
        api.getActivities(activeEventId).catch(() => []),
      ]);
      setBudgetData(b);
      setTasks(t);
      setVendors(v);
      setPlanDetails(pd);
      setActivities(Array.isArray(act) ? act : []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load dashboard data.';
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, [activeEventId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (activeEvent?.event_date) {
      const parsed = new Date(activeEvent.event_date);
      if (!isNaN(parsed.getTime())) {
        setCalendarDate(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
      }
    }
  }, [activeEvent?.event_date]);

  const handleTaskStatusChange = async (taskId: string, currentStatus: TaskStatus) => {
    if (!activeEventId) return;
    const newStatus = currentStatus === 'completed' ? 'pending' : 'completed';
    try {
      await api.updateTaskStatus(activeEventId, taskId, newStatus);
      const updated = await api.listTasks(activeEventId);
      setTasks(updated);
      refreshActiveEvent();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update task status.';
      showToast(msg, 'error');
    }
  };

  if (!activeEvent) {
    return (
      <div className={APP_CONTAINER_CLASS}>
        <EmptyState
          title="No active event selected"
          description="Create an event or select one from the top bar to see deadlines, budget allocation, tasks and risks."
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
      </div>
    );
  }

  // Budget figures sourced from backend
  const totalBudget = activeEvent.total_budget || 0;
  const allocatedBudget = budgetData?.allocated_budget ?? activeEvent.allocated_budget ?? 0;
  const unallocatedBudget =
    budgetData?.unallocated_budget ?? Math.max(0, totalBudget - allocatedBudget);
  const actualSpent = budgetData?.actual_expenses ?? activeEvent.actual_expenses ?? 0;
  const vendorCommitments = budgetData?.vendor_commitments ?? 0;
  const unspentBudget =
    budgetData?.unspent_budget ?? totalBudget - actualSpent - vendorCommitments;
  const cashRemaining = totalBudget - actualSpent;

  // Task deadlines: overdue first, then earliest upcoming due dates
  const todayMidnight = new Date();
  todayMidnight.setHours(0, 0, 0, 0);

  const openDeadlines = tasks
    .filter((t) => t.status !== 'completed')
    .map((t) => {
      const parsed = t.due_date ? new Date(t.due_date) : null;
      const validDate = parsed && !isNaN(parsed.getTime()) ? parsed : null;
      const isOverdue =
        t.status === 'overdue' || (validDate !== null && validDate < todayMidnight);
      return {
        ...t,
        parsedDue: validDate,
        isOverdue,
      };
    })
    .sort((a, b) => {
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      if (a.parsedDue && b.parsedDue) return a.parsedDue.getTime() - b.parsedDue.getTime();
      if (a.parsedDue) return -1;
      if (b.parsedDue) return 1;
      return 0;
    });

  // Deduplicated risks: merge budget deficit checks + agent_workflow risks so each appears once
  const uniqueRisksMap = new Map<string, UniqueRiskEntry>();
  const addRiskOnce = (entry: UniqueRiskEntry) => {
    const normalizedKey = entry.key.trim().toLowerCase();
    const existing = uniqueRisksMap.get(normalizedKey);
    if (!existing) {
      uniqueRisksMap.set(normalizedKey, entry);
      return;
    }
    if (SEVERITY_ORDER[entry.severity] < SEVERITY_ORDER[existing.severity]) {
      uniqueRisksMap.set(normalizedKey, entry);
    }
  };

  if (allocatedBudget > totalBudget) {
    addRiskOnce({
      key: 'budget-over-allocated',
      title: 'Budget allocation exceeds ceiling',
      description: `Allocated ${formatINR(allocatedBudget)} against ${formatINR(totalBudget)} ceiling.`,
      mitigation: 'Reduce variable categories or increase total event budget.',
      severity: 'high',
    });
  }

  if (unspentBudget < 0) {
    addRiskOnce({
      key: 'budget-deficit',
      title: 'Spending plus vendor commitments exceed budget',
      description: `Available balance is ${formatINR(unspentBudget)} after spending and confirmed vendors.`,
      mitigation: 'Renegotiate unconfirmed quotes or trim pending variable costs.',
      severity: 'critical',
    });
  }

  const rawWorkflowRisks: RiskItem[] = [
    ...(planDetails?.agent_workflow?.unresolved_risks ?? []),
    ...(planDetails?.agent_workflow?.final_review?.risks ?? []),
  ];

  rawWorkflowRisks.forEach((risk) => {
    const key = `${risk.title || ''}|${risk.description || ''}`;
    if (!key.replace('|', '').trim()) return;
    addRiskOnce({
      key,
      title: risk.title || 'Flagged risk',
      description: risk.description || '',
      mitigation: risk.mitigation,
      severity: normalizeSeverity(risk.severity),
    });
  });

  const dedupedRisks = Array.from(uniqueRisksMap.values()).sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
  );

  // Task & Vendor stats
  const completedTasks = tasks.filter((t) => t.status === 'completed');
  const taskProgressPct =
    tasks.length > 0 ? Math.round((completedTasks.length / tasks.length) * 100) : 0;

  const confirmedVendors = vendors.filter(
    (v) => v.booking_status === 'confirmed' || v.booking_status === 'booked'
  );
  const inProgressVendors = vendors.filter(
    (v) => v.booking_status === 'negotiating' || v.booking_status === 'contacted'
  );
  const pendingVendors = vendors.filter(
    (v) => v.booking_status === 'not_contacted' || !v.booking_status
  );
  const cancelledVendors = vendors.filter((v) => v.booking_status === 'cancelled');

  const budgetMetrics = [
    { name: 'Allocated', value: allocatedBudget, color: 'bg-[#FF6B35]' },
    { name: 'Actual spend', value: actualSpent, color: 'bg-[#B8A1FF]' },
    { name: 'Vendor commitments', value: vendorCommitments, color: 'bg-[#A8D5A2]' },
    { name: 'Unallocated', value: unallocatedBudget, color: 'bg-[#4D433C]' },
  ];

  // Compact calendar calculations
  const currentYear = calendarDate.getFullYear();
  const currentMonth = calendarDate.getMonth();
  const monthName = calendarDate.toLocaleString('default', { month: 'short' });
  const firstDayOfWeek = new Date(currentYear, currentMonth, 1).getDay();
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

  const eventDateObj = activeEvent.event_date ? new Date(activeEvent.event_date) : null;
  const isEventDay = (day: number) =>
    Boolean(
      eventDateObj &&
        !isNaN(eventDateObj.getTime()) &&
        eventDateObj.getFullYear() === currentYear &&
        eventDateObj.getMonth() === currentMonth &&
        eventDateObj.getDate() === day
    );

  const hasTaskDeadline = (day: number) =>
    tasks.some((t) => {
      if (!t.due_date) return false;
      const d = new Date(t.due_date);
      return (
        !isNaN(d.getTime()) &&
        d.getFullYear() === currentYear &&
        d.getMonth() === currentMonth &&
        d.getDate() === day
      );
    });

  const isDemoEvent = (ev: { description?: string | null }) =>
    Boolean((ev.description || '').includes('DEMO DATA') || (ev.description || '').includes('Sample data'));

  const portfolioPlannedBudget = events.reduce((sum, ev) => sum + Number(ev.total_budget || 0), 0);
  const portfolioUpcomingCount = events.filter(
    (ev) => ev.status !== 'completed' && ev.status !== 'cancelled' && (ev.days_remaining ?? 0) >= 0
  ).length;
  const portfolioTotalTasks = events.reduce((sum, ev) => sum + Number(ev.task_count || 0), 0);
  const portfolioCompletedTasks = events.reduce((sum, ev) => sum + Number(ev.completed_tasks || 0), 0);
  const portfolioTaskPct =
    portfolioTotalTasks > 0 ? Math.round((portfolioCompletedTasks / portfolioTotalTasks) * 100) : 0;

  return (
    <div className={`${APP_CONTAINER_CLASS} space-y-6`}>
      {/* Portfolio Summary + Event Switcher Cards */}
      {events.length > 0 && (
        <Card className="p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pb-3 border-b-2 border-[#1F1A17]">
            <div>
              <span className="font-retro-body text-[13px] font-medium text-[#4D433C] block">
                Total events
              </span>
              <span className="font-stat-value text-[28px] font-bold leading-tight text-[#1F1A17]">
                {events.length}
              </span>
            </div>
            <div>
              <span className="font-retro-body text-[13px] font-medium text-[#4D433C] block">
                Total planned budget
              </span>
              <span className="font-stat-value text-[28px] font-bold leading-tight text-[#1F1A17]">
                {formatINR(portfolioPlannedBudget)}
              </span>
            </div>
            <div>
              <span className="font-retro-body text-[13px] font-medium text-[#4D433C] block">
                Upcoming events
              </span>
              <span className="font-stat-value text-[28px] font-bold leading-tight text-[#1F1A17]">
                {portfolioUpcomingCount}
              </span>
            </div>
            <div>
              <span className="font-retro-body text-[13px] font-medium text-[#4D433C] block">
                Task completion
              </span>
              <span className="font-stat-value text-[28px] font-bold leading-tight text-[#1F1A17]">
                {portfolioTaskPct}%
              </span>
              <span className="font-retro-body text-xs font-medium text-[#4D433C] tabular-nums block">
                {portfolioCompletedTasks} of {portfolioTotalTasks} done
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {events.slice(0, 6).map((ev) => {
              const selected = ev.id === activeEvent.id;
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setActiveEventId(ev.id)}
                  className={`p-3 border-2 border-[#1F1A17] text-left transition-colors cursor-pointer space-y-1.5 ${
                    selected ? 'bg-[#FF6B35]/20 shadow-[3px_3px_0_0_#1F1A17]' : 'bg-[#F3E9D7] hover:bg-[#EADEC9]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-retro-body text-sm font-bold text-[#1F1A17] break-words">
                      {ev.name}
                    </span>
                    {isDemoEvent(ev) && (
                      <Badge variant="secondary" font="mono" className="shrink-0">
                        DEMO DATA
                      </Badge>
                    )}
                  </div>
                  <p className="font-retro-body text-xs font-medium text-[#4D433C] tabular-nums">
                    {formatDate(ev.event_date)} · {ev.event_type.replace('_', ' ')}
                  </p>
                  <div className="flex items-center justify-between gap-2 font-stat-value text-sm font-bold text-[#1F1A17]">
                    <span>{formatINR(ev.total_budget)}</span>
                    <span className="text-xs font-medium text-[#4D433C]">{ev.guest_count} guests</span>
                  </div>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {/* Event Header: name, date, compact thumbnail, and quick navigation */}
      <PageHeader
        title={activeEvent.name}
        subtitle={`${formatDate(activeEvent.event_date)} · ${activeEvent.location || 'Location TBA'} · ${activeEvent.guest_count} guests · ${activeEvent.days_remaining ?? 0} days remaining`}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {isDemoEvent(activeEvent) && (
              <Badge variant="secondary" font="mono">
                DEMO DATA
              </Badge>
            )}
            <img
              src={getEventThumbImage(activeEvent.event_type, activeEvent.name)}
              alt={activeEvent.name}
              className="w-12 h-12 object-cover border-2 border-[#1F1A17] shrink-0"
            />
            <Button type="button" variant="outline" size="sm" onClick={() => navigate('/events')}>
              All events
            </Button>
            <Button type="button" variant="default" size="sm" onClick={() => navigate('/planner')}>
              Create event
            </Button>
          </div>
        }
      />

      {loadError && <ErrorState message={loadError} onRetry={loadData} />}

      {loading && tasks.length === 0 && !budgetData ? (
        <LoadingState message="Loading event overview..." />
      ) : (
        <>
          {/* 1. Priority Attention: Overdue & Upcoming Deadlines + Deduplicated Top Risks */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Deadlines */}
            <Card className="lg:col-span-6 p-5 space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b-2 border-[#1F1A17]">
                <h2 className="font-retro-body text-xl font-bold text-[#1F1A17] leading-none">
                  Deadlines & urgent tasks
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/timeline')}
                  className="font-retro-body text-xs font-bold uppercase text-[#1F1A17] underline underline-offset-4 hover:text-[#B42318] cursor-pointer whitespace-nowrap shrink-0"
                >
                  Open timeline
                </button>
              </div>

              {openDeadlines.length === 0 ? (
                <p className="font-retro-body text-sm text-[#4D433C] py-2">
                  No pending or overdue deadlines right now.
                </p>
              ) : (
                <ul className="divide-y divide-[#1F1A17]/20">
                  {openDeadlines.slice(0, 5).map((task) => (
                    <li
                      key={task.id}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-retro-body text-sm font-bold text-[#1F1A17] break-words">
                          {task.name}
                        </p>
                        <p className="font-retro-body text-[13px] font-medium text-[#4D433C] tabular-nums">
                          {task.due_date ? formatDate(task.due_date) : 'No due date'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {task.isOverdue && (
                          <Badge variant="destructive" font="mono">
                            Overdue
                          </Badge>
                        )}
                        <Badge
                          variant={task.priority === 'critical' || task.priority === 'high' ? 'default' : 'outline'}
                          font="mono"
                        >
                          {task.priority || 'medium'}
                        </Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Top Risks (deduplicated) */}
            <Card className="lg:col-span-6 p-5 space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b-2 border-[#1F1A17]">
                <h2 className="font-retro-body text-xl font-bold text-[#1F1A17] leading-none">
                  Top risks
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/workspace?tab=agents')}
                  className="font-retro-body text-xs font-bold uppercase text-[#1F1A17] underline underline-offset-4 hover:text-[#B42318] cursor-pointer whitespace-nowrap shrink-0"
                >
                  Open workspace
                </button>
              </div>

              {dedupedRisks.length === 0 ? (
                <p className="font-retro-body text-sm font-semibold text-[#1F1A17] py-2">
                  No active budget or plan risks detected for this baseline.
                </p>
              ) : (
                <ul className="divide-y divide-[#1F1A17]/20">
                  {dedupedRisks.slice(0, 4).map((risk) => (
                    <li
                      key={risk.key}
                      className="py-3 first:pt-0 last:pb-0 space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-retro-body text-sm font-bold text-[#1F1A17]">
                          {risk.title}
                        </p>
                        <Badge variant={severityBadgeVariant(risk.severity)} font="mono" className="shrink-0">
                          {risk.severity}
                        </Badge>
                      </div>
                      {risk.description && (
                        <p className="font-retro-body text-xs text-[#4D433C]">
                          {risk.description}
                        </p>
                      )}
                      {risk.mitigation && (
                        <p className="font-retro-body text-xs text-[#1F1A17]">
                          <span className="font-bold">Action:</span> {risk.mitigation}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {/* 2. Budget Summary */}
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b-2 border-[#1F1A17]">
              <div>
                <h2 className="font-retro-body text-xl font-bold text-[#1F1A17] leading-none">
                  Budget
                </h2>
                <p className="font-retro-body text-[13px] sm:text-sm font-medium text-[#4D433C] tabular-nums mt-1">
                  Ceiling {formatINR(totalBudget)} · Cash remaining {formatINR(cashRemaining)} · After commitments {formatINR(unspentBudget)}
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => navigate('/budget')}>
                Manage budget
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {budgetMetrics.map((metric) => {
                const pct =
                  totalBudget > 0
                    ? Math.min(100, Math.max(0, Math.round((metric.value / totalBudget) * 100)))
                    : 0;
                const overCap = metric.value > totalBudget;
                return (
                  <div key={metric.name} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-retro-body text-sm font-medium text-[#4D433C]">
                        {metric.name}
                      </span>
                      <span className="font-stat-value text-base font-bold text-[#1F1A17]">
                        {formatINR(metric.value)}
                      </span>
                    </div>
                    <Progress
                      value={pct}
                      variant="retro"
                      progressBg={overCap ? 'bg-[#D93A2B]' : metric.color}
                      aria-label={`${metric.name}: ${pct}%`}
                    />
                  </div>
                );
              })}
            </div>
          </Card>

          {/* 3. Tasks, Vendors & Compact Calendar */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Tasks Checklist */}
            <Card className="lg:col-span-6 p-5 space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b-2 border-[#1F1A17]">
                <div>
                  <h2 className="font-retro-body text-xl font-bold text-[#1F1A17] leading-none">
                    Tasks
                  </h2>
                  <p className="font-retro-body text-[13px] font-medium text-[#4D433C] tabular-nums mt-1">
                    {completedTasks.length} of {tasks.length} completed ({taskProgressPct}%)
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => navigate('/tasks')}>
                  Manage tasks
                </Button>
              </div>

              <Progress
                value={taskProgressPct}
                variant="retro"
                progressBg="bg-[#A8D5A2]"
                aria-label={`Task completion: ${taskProgressPct}%`}
              />

              {tasks.length === 0 ? (
                <p className="font-retro-body text-sm text-[#4D433C] py-2">
                  No tasks created yet.
                </p>
              ) : (
                <ul className="divide-y divide-[#1F1A17]/20">
                  {tasks.slice(0, 5).map((task) => {
                    const isDone = task.status === 'completed';
                    return (
                      <li key={task.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleTaskStatusChange(task.id, task.status)}
                            aria-label={isDone ? `Mark ${task.name} pending` : `Mark ${task.name} completed`}
                            className={`mt-0.5 w-5 h-5 border-2 border-[#1F1A17] flex items-center justify-center shrink-0 cursor-pointer ${
                              isDone ? 'bg-[#A8D5A2]' : 'bg-[#F3E9D7] hover:bg-[#FF6B35]'
                            }`}
                          >
                            {isDone && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                          </button>
                          <span
                            className={`font-retro-body text-sm font-medium break-words ${
                              isDone ? 'line-through text-[#786B61]' : 'text-[#1F1A17]'
                            }`}
                          >
                            {task.name}
                          </span>
                        </div>
                        <span className="font-retro-body text-[13px] font-medium text-[#4D433C] shrink-0 whitespace-nowrap pt-0.5 tabular-nums">
                          {task.due_date ? formatDate(task.due_date) : 'No date'}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            {/* Vendors Summary + Compact Calendar */}
            <div className="lg:col-span-6 space-y-6">
              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-3 pb-3 border-b-2 border-[#1F1A17]">
                  <div>
                    <h2 className="font-retro-body text-xl font-bold text-[#1F1A17] leading-none">
                      Vendors
                    </h2>
                    <p className="font-retro-body text-[13px] font-medium text-[#4D433C] tabular-nums mt-1">
                      {confirmedVendors.length} of {vendors.length} confirmed
                    </p>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => navigate('/vendors')}>
                    View vendors
                  </Button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div className="pt-2 border-t-4 border-[#A8D5A2]">
                    <span className="font-retro-body text-[13px] font-medium text-[#4D433C] block">Confirmed</span>
                    <span className="font-stat-value text-[28px] font-bold leading-tight text-[#1F1A17]">{confirmedVendors.length}</span>
                  </div>
                  <div className="pt-2 border-t-4 border-[#FF6B35]">
                    <span className="font-retro-body text-[13px] font-medium text-[#4D433C] block">In progress</span>
                    <span className="font-stat-value text-[28px] font-bold leading-tight text-[#1F1A17]">{inProgressVendors.length}</span>
                  </div>
                  <div className="pt-2 border-t-4 border-[#B8A1FF]">
                    <span className="font-retro-body text-[13px] font-medium text-[#4D433C] block">Pending</span>
                    <span className="font-stat-value text-[28px] font-bold leading-tight text-[#1F1A17]">{pendingVendors.length}</span>
                  </div>
                  <div className="pt-2 border-t-4 border-[#D93A2B]">
                    <span className="font-retro-body text-[13px] font-medium text-[#4D433C] block">Cancelled</span>
                    <span className="font-stat-value text-[28px] font-bold leading-tight text-[#1F1A17]">{cancelledVendors.length}</span>
                  </div>
                </div>
              </Card>

              {/* Compact Month Calendar */}
              <Card className="p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-retro-body text-sm font-bold text-[#1F1A17] tabular-nums">
                    {monthName} {currentYear}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setCalendarDate(new Date(currentYear, currentMonth - 1, 1))}
                      className="w-7 h-7 border-2 border-[#1F1A17] bg-[#F3E9D7] hover:bg-[#FF6B35] flex items-center justify-center cursor-pointer"
                      aria-label="Previous month"
                    >
                      <ChevronLeft size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCalendarDate(new Date(currentYear, currentMonth + 1, 1))}
                      className="w-7 h-7 border-2 border-[#1F1A17] bg-[#F3E9D7] hover:bg-[#FF6B35] flex items-center justify-center cursor-pointer"
                      aria-label="Next month"
                    >
                      <ChevronRight size={13} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center font-retro-body text-xs font-semibold text-[#4D433C]">
                  {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                    <span key={d}>{d}</span>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1 text-center font-retro-body text-xs tabular-nums">
                  {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
                    <div key={`empty-${idx}`} className="h-6" />
                  ))}
                  {Array.from({ length: daysInMonth }).map((_, idx) => {
                    const day = idx + 1;
                    const isEvent = isEventDay(day);
                    const hasDue = hasTaskDeadline(day);
                    return (
                      <div
                        key={`day-${day}`}
                        className={`h-6 flex items-center justify-center relative border ${
                          isEvent
                            ? 'bg-[#FF6B35] border-[#1F1A17] font-bold text-[#1F1A17]'
                            : 'border-transparent text-[#1F1A17]'
                        }`}
                      >
                        <span>{day}</span>
                        {hasDue && !isEvent && (
                          <span className="w-1 h-1 bg-[#1F1A17] absolute bottom-0.5 right-0.5" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>

              {activities.length > 0 && (
                <Card className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between border-b-2 border-[#1F1A17] pb-2">
                    <span className="font-retro-body text-sm font-bold text-[#1F1A17]">
                      Recent activity
                    </span>
                  </div>
                  <ul className="divide-y divide-[#1F1A17]/20">
                    {activities.slice(0, 4).map((act) => (
                      <li key={act.id} className="py-2 first:pt-0 last:pb-0">
                        <p className="font-retro-body text-[13px] font-semibold text-[#1F1A17]">
                          {act.action}
                        </p>
                        {act.details && (
                          <p className="font-retro-body text-xs text-[#4D433C] break-words">
                            {act.details}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
