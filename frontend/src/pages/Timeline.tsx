import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import api from '../api/client';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { PageHeader } from '@/components/app/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/app/StateNotice';
import { APP_CONTAINER_CLASS } from '../data/landingContent';
import { formatDate } from '../utils/format';

// Deterministic Kahn topological sort preserving original discovery order
function topologicalSort(tasks: any[]): any[] | { error: string } {
  const taskMap = new Map<string, any>();
  const indegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  tasks.forEach((t) => {
    taskMap.set(t.id, t);
    indegree.set(t.id, 0);
    adj.set(t.id, []);
  });

  tasks.forEach((t) => {
    const deps: string[] = t.dependency_ids || [];
    deps.forEach((depId) => {
      if (!taskMap.has(depId)) return;
      indegree.set(t.id, (indegree.get(t.id) ?? 0) + 1);
      adj.get(depId)!.push(t.id);
    });
  });

  const queue: string[] = [];
  tasks.forEach((t) => {
    if ((indegree.get(t.id) ?? 0) === 0) queue.push(t.id);
  });

  const result: any[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    result.push(taskMap.get(id));
    const neighbors = adj.get(id) || [];
    neighbors.forEach((n) => {
      indegree.set(n, (indegree.get(n) ?? 0) - 1);
      if ((indegree.get(n) ?? 0) === 0) queue.push(n);
    });
  }

  if (result.length !== tasks.length) {
    return { error: 'Circular dependency detected among tasks.' };
  }
  return result;
}

export default function Timeline() {
  const { activeEvent, activeEventId } = useApp();
  const navigate = useNavigate();

  const [tasks, setTasks] = useState<any[]>([]);
  const [cycleError, setCycleError] = useState<string | null>(null);
  const [validation, setValidation] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadTimeline = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [t, val] = await Promise.all([
        api.listTasks(activeEventId),
        api.validatePlan(activeEventId),
      ]);
      const list = Array.isArray(t) ? t : [];
      const sorted = topologicalSort(list);
      if (Array.isArray(sorted)) {
        setCycleError(null);
        setTasks(sorted);
      } else {
        setCycleError(sorted.error);
        setTasks(list);
      }
      setValidation(val);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load timeline schedule.';
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, [activeEventId]);

  useEffect(() => {
    loadTimeline();
  }, [loadTimeline]);

  if (!activeEvent) {
    return (
      <div className={APP_CONTAINER_CLASS}>
        <EmptyState
          title="No active event selected"
          description="Select an existing event or create one first to inspect dated task sequences and dependencies."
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

  const conflicts: string[] = validation?.scheduling?.conflicts || [];
  const impossibleDeadlines: any[] = validation?.scheduling?.impossible_deadlines || [];
  const computedSchedule: Record<string, { start_date?: string; end_date?: string }> =
    validation?.scheduling?.schedule || {};
  const taskNameById = new Map(tasks.map((t) => [t.id, t.name]));

  return (
    <div className={`${APP_CONTAINER_CLASS} space-y-6`}>
      <PageHeader
        title="Timeline"
        subtitle={`Topological task schedule and dependency order for ${activeEvent.name}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2 font-retro-mono text-xs">
            <Badge variant="outline" font="mono">
              Event: {formatDate(activeEvent.event_date)}
            </Badge>
            <Badge variant="secondary" font="mono">
              {activeEvent.days_remaining}d remaining
            </Badge>
          </div>
        }
      />

      {loadError && <ErrorState message={loadError} onRetry={loadTimeline} />}

      {conflicts.length > 0 && (
        <div
          role="alert"
          className="border-2 border-[#1F1A17] bg-[#FDE6E2] p-4 space-y-2 text-sm font-retro-body text-[#1F1A17]"
        >
          <p className="font-retro-body text-xs font-bold uppercase text-[#B42318]">
            Scheduling conflicts detected
          </p>
          <ul className="list-disc list-inside space-y-1 text-xs">
            {conflicts.map((c, idx) => (
              <li key={idx}>{c}</li>
            ))}
          </ul>
        </div>
      )}

      {cycleError && (
        <div
          role="alert"
          className="border-2 border-[#1F1A17] bg-[#FDE6E2] p-4 text-sm font-retro-body font-semibold text-[#D93A2B]"
        >
          {cycleError}
        </div>
      )}

      {loading && tasks.length === 0 ? (
        <LoadingState message="Building dependency timeline..." />
      ) : tasks.length === 0 ? (
        <EmptyState
          title="No scheduled tasks yet"
          description="Add tasks with due dates and dependencies on the Tasks page to view the execution sequence."
          action={
            <Button type="button" onClick={() => navigate('/tasks')}>
              Manage tasks
            </Button>
          }
        />
      ) : (
        <Card className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
            <h2 className="font-retro-body text-xl font-bold text-[#1F1A17] leading-none">
              Execution sequence ({tasks.length})
            </h2>
            <Button type="button" variant="outline" size="sm" onClick={() => navigate('/tasks')}>
              Edit tasks
            </Button>
          </div>

          <ol className="divide-y divide-[#1F1A17]/20">
            {tasks.map((task, idx) => {
              const isImpossible = impossibleDeadlines.some((d: any) => d.task_id === task.id);
              const isCompleted = task.status === 'completed';
              const scheduledDates = computedSchedule[task.id];
              const depNames = (task.dependency_ids || [])
                .map((id: string) => taskNameById.get(id))
                .filter(Boolean);

              return (
                <li key={task.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-retro-mono text-xs font-bold px-2 py-0.5 border-2 border-[#1F1A17] bg-[#EADEC9] text-[#1F1A17] shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span
                        className={`font-retro-body text-base font-bold break-words ${
                          isCompleted ? 'line-through text-[#786B61]' : 'text-[#1F1A17]'
                        }`}
                      >
                        {task.name}
                      </span>
                      {task.is_milestone && (
                        <Badge variant="secondary" font="mono">
                          Milestone
                        </Badge>
                      )}
                      {isImpossible && (
                        <Badge variant="destructive" font="mono">
                          Deadline conflict
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <Badge
                        variant={task.priority === 'critical' || task.priority === 'high' ? 'destructive' : 'outline'}
                        font="mono"
                      >
                        {task.priority}
                      </Badge>
                      <Badge variant={isCompleted ? 'success' : 'outline'} font="mono">
                        {task.status}
                      </Badge>
                    </div>
                  </div>

                  {task.description && (
                    <p className="font-retro-body text-xs text-[#4D433C] leading-relaxed">
                      {task.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-retro-body text-[13px] font-medium text-[#4D433C] tabular-nums">
                    {scheduledDates?.start_date && scheduledDates?.end_date && (
                      <span className="text-[#1F1A17] font-bold">
                        Window: {formatDate(scheduledDates.start_date)} to {formatDate(scheduledDates.end_date)}
                      </span>
                    )}
                    {task.due_date && <span>Due: {formatDate(task.due_date)}</span>}
                    <span>Duration: {task.duration_days} day(s)</span>
                  </div>

                  {task.dependency_ids && task.dependency_ids.length > 0 && (
                    <p className="font-retro-body text-[13px] font-medium text-[#1F1A17]">
                      Depends on:{' '}
                      {depNames.length > 0
                        ? depNames.join(', ')
                        : `${task.dependency_ids.length} prerequisite task(s)`}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </Card>
      )}
    </div>
  );
}
