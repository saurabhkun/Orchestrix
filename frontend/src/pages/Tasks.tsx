import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import api from '../api/client';
import type { TaskItem, TaskPriority, TaskStatus } from '../api/types';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Dialog } from '@/components/ui/8bit/dialog';
import { Input, Textarea } from '@/components/ui/8bit/input';
import { Progress } from '@/components/ui/8bit/progress';
import { Select } from '@/components/ui/8bit/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/8bit/table';
import { PageHeader } from '@/components/app/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/app/StateNotice';
import { useToast } from '@/components/app/ToastContext';
import { APP_CONTAINER_CLASS } from '../data/landingContent';
import { formatDate } from '../utils/format';

const FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'blocked', label: 'Blocked' },
];

function priorityBadgeVariant(priority: string): 'destructive' | 'default' | 'outline' {
  if (priority === 'critical' || priority === 'high') return 'destructive';
  if (priority === 'medium') return 'default';
  return 'outline';
}

export default function Tasks() {
  const { activeEvent, activeEventId, refreshActiveEvent } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // New task dialog state
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [durationDays, setDurationDays] = useState('2');
  const [dueDate, setDueDate] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [isMilestone, setIsMilestone] = useState(false);
  const [selectedDeps, setSelectedDeps] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Delete confirmation dialog state
  const [deleteTarget, setDeleteTarget] = useState<TaskItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const mutatingRef = useRef(false);

  const loadTasks = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.listTasks(activeEventId);
      setTasks(Array.isArray(data) ? data : []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load tasks.';
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, [activeEventId]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const resetTaskForm = () => {
    setName('');
    setDescription('');
    setPriority('medium');
    setDurationDays('2');
    setDueDate('');
    setAssignedTo('');
    setIsMilestone(false);
    setSelectedDeps([]);
    setFormError(null);
  };

  const openTaskDialog = () => {
    resetTaskForm();
    setShowCreateDialog(true);
  };

  const handleToggleStatus = async (task: TaskItem) => {
    if (!activeEventId || mutatingRef.current) return;
    const next: TaskStatus = task.status === 'completed' ? 'pending' : 'completed';
    mutatingRef.current = true;
    setActionError(null);
    try {
      await api.updateTaskStatus(activeEventId, task.id, next);
      await loadTasks();
      refreshActiveEvent();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update task status.';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      mutatingRef.current = false;
    }
  };

  const handleStatusSelect = async (taskId: string, nextStatus: TaskStatus) => {
    if (!activeEventId || mutatingRef.current) return;
    mutatingRef.current = true;
    setActionError(null);
    try {
      await api.updateTask(activeEventId, taskId, { status: nextStatus });
      showToast('Task status updated.', 'success');
      await loadTasks();
      refreshActiveEvent();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update task status.';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      mutatingRef.current = false;
    }
  };

  const handleConfirmDelete = async () => {
    if (!activeEventId || !deleteTarget || mutatingRef.current) return;
    mutatingRef.current = true;
    setDeleting(true);
    setActionError(null);
    try {
      await api.deleteTask(activeEventId, deleteTarget.id);
      setDeleteTarget(null);
      showToast('Task deleted.', 'success');
      await loadTasks();
      refreshActiveEvent();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete task.';
      setActionError(msg);
      showToast(msg, 'error');
      setDeleteTarget(null);
    } finally {
      mutatingRef.current = false;
      setDeleting(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEventId || mutatingRef.current) return;

    if (!name.trim()) {
      setFormError('Enter a task name.');
      return;
    }

    const parsedDuration = Number(durationDays);
    if (!Number.isInteger(parsedDuration) || parsedDuration <= 0) {
      setFormError('Duration must be a positive whole number of days.');
      return;
    }

    setFormError(null);
    mutatingRef.current = true;
    setSubmitting(true);
    try {
      await api.createTask(activeEventId, {
        name: name.trim(),
        description: description.trim() || undefined,
        priority,
        duration_days: parsedDuration,
        due_date: dueDate || undefined,
        assigned_to: assignedTo.trim() || undefined,
        is_milestone: isMilestone,
        dependency_ids: selectedDeps.length > 0 ? selectedDeps : undefined,
      });
      setShowCreateDialog(false);
      resetTaskForm();
      showToast('Task created.', 'success');
      await loadTasks();
      refreshActiveEvent();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create task.';
      setFormError(msg);
    } finally {
      mutatingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!activeEvent) {
    return (
      <div className={APP_CONTAINER_CLASS}>
        <EmptyState
          title="No active event selected"
          description="Select an existing event or create one first to manage preparation tasks and deadlines."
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

  const filteredTasks = tasks.filter((t) => filter === 'all' || t.status === filter);
  const completedCount = tasks.filter((t) => t.status === 'completed').length;
  const pctDone = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  return (
    <div className={`${APP_CONTAINER_CLASS} space-y-6`}>
      <PageHeader
        title="Tasks"
        subtitle={`Deadlines, milestones and execution checklist for ${activeEvent.name}.`}
        actions={
          <Button type="button" size="sm" onClick={openTaskDialog}>
            <Plus size={14} aria-hidden="true" />
            New task
          </Button>
        }
      />

      {loadError && <ErrorState message={loadError} onRetry={loadTasks} />}
      {actionError && <ErrorState message={actionError} />}

      {loading && tasks.length === 0 ? (
        <LoadingState message="Loading tasks..." />
      ) : (
        <Card className="p-5 space-y-4">
          {/* Filter + Progress Bar Header */}
          <div className="space-y-3 pb-4 border-b-2 border-[#1F1A17]">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter tasks by status">
                {FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFilter(opt.value)}
                    aria-pressed={filter === opt.value}
                    className={`px-3 py-1.5 font-retro-mono text-xs font-bold uppercase border-2 cursor-pointer transition-colors ${
                      filter === opt.value
                        ? 'bg-[#FF6B35] text-[#1F1A17] border-[#1F1A17] shadow-[2px_2px_0_0_#1F1A17]'
                        : 'bg-[#F3E9D7] text-[#4D433C] border-transparent hover:border-[#1F1A17] hover:text-[#1F1A17]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <span className="font-retro-mono text-xs font-bold text-[#1F1A17] shrink-0">
                {completedCount} of {tasks.length} completed ({pctDone}%)
              </span>
            </div>

            <Progress
              value={pctDone}
              variant="retro"
              progressBg="bg-[#A8D5A2]"
              aria-label={`Task completion: ${pctDone}%`}
            />
          </div>

          {tasks.length === 0 ? (
            <EmptyState
              title="No tasks yet"
              description="Add tasks with due dates, durations and dependencies to coordinate event prep."
              action={
                <Button type="button" onClick={openTaskDialog}>
                  <Plus size={14} aria-hidden="true" />
                  Add first task
                </Button>
              }
            />
          ) : filteredTasks.length === 0 ? (
            <EmptyState
              title="No tasks match this filter"
              description="Switch back to All to inspect every task in the plan."
              action={
                <Button type="button" variant="outline" size="sm" onClick={() => setFilter('all')}>
                  Show all tasks
                </Button>
              }
            />
          ) : (
            <>
              {/* Mobile Task List */}
              <ul className="md:hidden divide-y divide-[#1F1A17]/20">
                {filteredTasks.map((task) => {
                  const isCompleted = task.status === 'completed';
                  return (
                    <li key={task.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(task)}
                            aria-label={
                              isCompleted
                                ? `Mark ${task.name} pending`
                                : `Mark ${task.name} completed`
                            }
                            className={`mt-0.5 w-5 h-5 border-2 border-[#1F1A17] flex items-center justify-center shrink-0 cursor-pointer ${
                              isCompleted ? 'bg-[#A8D5A2]' : 'bg-[#F3E9D7] hover:bg-[#FF6B35]'
                            }`}
                          >
                            {isCompleted && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                          </button>

                          <div className="min-w-0 space-y-1">
                            <p
                              className={`font-retro-body text-sm font-bold break-words ${
                                isCompleted ? 'line-through text-[#786B61]' : 'text-[#1F1A17]'
                              }`}
                            >
                              {task.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {task.is_milestone && (
                                <Badge variant="secondary" font="mono">
                                  Milestone
                                </Badge>
                              )}
                              <Badge variant={priorityBadgeVariant(task.priority)} font="mono">
                                {task.priority}
                              </Badge>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          aria-label={`Delete ${task.name}`}
                          onClick={() => setDeleteTarget(task)}
                          className="p-1.5 border-2 border-[#1F1A17] bg-[#F3E9D7] text-[#1F1A17] hover:bg-[#D93A2B] hover:text-[#FBF5E9] cursor-pointer shrink-0"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>

                      {task.description && (
                        <p className="font-retro-body text-xs text-[#4D433C] pl-8">
                          {task.description}
                        </p>
                      )}

                      <div className="pl-8 space-y-2">
                        <p className="font-retro-body text-[13px] font-medium text-[#4D433C] tabular-nums">
                          {task.duration_days}d ·{' '}
                          {task.due_date ? `Due ${formatDate(task.due_date)}` : 'No due date'}
                          {task.assigned_to ? ` · ${task.assigned_to}` : ''}
                        </p>

                        <div className="w-44">
                          <Select
                            aria-label={`Status for ${task.name}`}
                            value={task.status}
                            onChange={(e) => handleStatusSelect(task.id, e.target.value as TaskStatus)}
                            className="py-1.5 text-xs"
                          >
                            <option value="pending">Pending</option>
                            <option value="in_progress">In progress</option>
                            <option value="completed">Completed</option>
                            <option value="blocked">Blocked</option>
                          </Select>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Desktop Task Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Done</TableHead>
                      <TableHead>Task</TableHead>
                      <TableHead>Due &amp; Duration</TableHead>
                      <TableHead>Priority</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Remove</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredTasks.map((task) => {
                      const isCompleted = task.status === 'completed';
                      return (
                        <TableRow key={task.id}>
                          <TableCell className="w-12">
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(task)}
                              aria-label={
                                isCompleted
                                  ? `Mark ${task.name} pending`
                                  : `Mark ${task.name} completed`
                              }
                              className={`w-5 h-5 border-2 border-[#1F1A17] flex items-center justify-center cursor-pointer ${
                                isCompleted ? 'bg-[#A8D5A2]' : 'bg-[#F3E9D7] hover:bg-[#FF6B35]'
                              }`}
                            >
                              {isCompleted && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                            </button>
                          </TableCell>
                          <TableCell>
                            <div className="space-y-0.5 max-w-md">
                              <span
                                className={`font-bold block ${
                                  isCompleted ? 'line-through text-[#786B61]' : 'text-[#1F1A17]'
                                }`}
                              >
                                {task.name}
                              </span>
                              {task.description && (
                                <span className="text-xs text-[#4D433C] block">
                                  {task.description}
                                </span>
                              )}
                              {task.assigned_to && (
                                <span className="font-retro-body text-xs font-medium text-[#4D433C] block">
                                  Owner: {task.assigned_to}
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="font-retro-body text-sm whitespace-nowrap tabular-nums">
                            <span className="font-bold block">
                              {task.due_date ? formatDate(task.due_date) : 'No due date'}
                            </span>
                            <span className="text-xs font-medium text-[#4D433C]">{task.duration_days} day(s)</span>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant={priorityBadgeVariant(task.priority)} font="mono">
                                {task.priority}
                              </Badge>
                              {task.is_milestone && (
                                <Badge variant="secondary" font="mono">
                                  Milestone
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="min-w-40">
                            <Select
                              aria-label={`Status for ${task.name}`}
                              value={task.status}
                              onChange={(e) => handleStatusSelect(task.id, e.target.value as TaskStatus)}
                              className="py-1.5 text-xs"
                            >
                              <option value="pending">Pending</option>
                              <option value="in_progress">In progress</option>
                              <option value="completed">Completed</option>
                              <option value="blocked">Blocked</option>
                            </Select>
                          </TableCell>
                          <TableCell className="text-right">
                            <button
                              type="button"
                              aria-label={`Delete ${task.name}`}
                              onClick={() => setDeleteTarget(task)}
                              className="p-2 border-2 border-[#1F1A17] bg-[#F3E9D7] text-[#1F1A17] hover:bg-[#D93A2B] hover:text-[#FBF5E9] cursor-pointer"
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </Card>
      )}

      {/* Dialog: Create Task */}
      <Dialog
        open={showCreateDialog}
        onClose={() => {
          setShowCreateDialog(false);
          setFormError(null);
        }}
        title="New task"
        description="Set a duration, deadline and optional prerequisite tasks."
      >
        <form noValidate onSubmit={handleCreateTask} className="space-y-4">
          {formError && <ErrorState message={formError} />}

          <div className="space-y-1.5">
            <label
              htmlFor="task-name"
              className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
            >
              Task name
            </label>
            <Input
              id="task-name"
              type="text"
              placeholder="Confirm venue curfew permit"
              value={name}
              disabled={submitting}
              onChange={(e) => {
                setName(e.target.value);
                setFormError(null);
              }}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="task-description"
              className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
            >
              Description (optional)
            </label>
            <Textarea
              id="task-description"
              rows={2}
              placeholder="Notes, deliverables or vendor contact..."
              value={description}
              disabled={submitting}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="task-priority"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Priority
              </label>
              <Select
                id="task-priority"
                value={priority}
                disabled={submitting}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="task-duration"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Duration (days)
              </label>
              <Input
                id="task-duration"
                type="number"
                min="1"
                step="1"
                value={durationDays}
                disabled={submitting}
                onChange={(e) => {
                  setDurationDays(e.target.value);
                  setFormError(null);
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="task-due-date"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Due date
              </label>
              <Input
                id="task-due-date"
                type="date"
                value={dueDate}
                disabled={submitting}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="task-assigned"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Assigned to (optional)
              </label>
              <Input
                id="task-assigned"
                type="text"
                placeholder="Production lead"
                value={assignedTo}
                disabled={submitting}
                onChange={(e) => setAssignedTo(e.target.value)}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer font-retro-body text-xs font-medium text-[#1F1A17]">
            <input
              type="checkbox"
              checked={isMilestone}
              disabled={submitting}
              onChange={(e) => setIsMilestone(e.target.checked)}
              className="w-4 h-4 accent-[#FF6B35]"
            />
            <span>Mark as major milestone</span>
          </label>

          {tasks.length > 0 && (
            <div className="space-y-1.5">
              <p className="font-retro-mono text-xs font-bold uppercase text-[#1F1A17]">
                Prerequisite tasks (optional)
              </p>
              <div className="max-h-32 overflow-y-auto border-2 border-[#1F1A17] bg-[#F3E9D7] p-2.5 space-y-1.5">
                {tasks.map((t) => {
                  const checked = selectedDeps.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className="flex items-center gap-2 text-xs font-retro-body text-[#1F1A17] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={submitting}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedDeps((prev) => [...prev, t.id]);
                          } else {
                            setSelectedDeps((prev) => prev.filter((id) => id !== t.id));
                          }
                        }}
                        className="w-4 h-4 accent-[#FF6B35]"
                      />
                      <span>{t.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-3 border-t-2 border-[#1F1A17]">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => setShowCreateDialog(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create task'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Dialog: Delete Task Confirmation */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete task"
        description={`Delete "${deleteTarget?.name || ''}" from the task checklist?`}
      >
        <div className="flex justify-end gap-2.5">
          <Button
            type="button"
            variant="outline"
            disabled={deleting}
            onClick={() => setDeleteTarget(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={deleting}
            onClick={handleConfirmDelete}
          >
            {deleting ? 'Deleting...' : 'Delete task'}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
