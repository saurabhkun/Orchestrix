import { useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { EventItem } from '../api/types';
import api from '../api/client';
import CreateEventModal from '../components/CreateEventModal';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Dialog } from '@/components/ui/8bit/dialog';
import { Input } from '@/components/ui/8bit/input';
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
import { formatDate, formatINR } from '../utils/format';

export default function MyEvents() {
  const { events, activeEventId, setActiveEventId, loading, eventsError, refreshEvents } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [isModalOpen, setIsModalOpen] = useState(searchParams.get('create') === 'true');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [eventToDelete, setEventToDelete] = useState<EventItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deletingRef = useRef(false);

  const handleSelectEvent = (id: string) => {
    setActiveEventId(id);
    navigate('/dashboard');
  };

  const handleConfirmDelete = async () => {
    if (!eventToDelete || deletingRef.current) return;
    const targetId = eventToDelete.id;
    deletingRef.current = true;
    setIsDeleting(true);
    setDeleteError(null);

    try {
      await api.deleteEvent(targetId);
      if (activeEventId === targetId) {
        const remaining = events.filter((e) => e.id !== targetId);
        setActiveEventId(remaining.length > 0 ? remaining[0].id : null);
      }
      await refreshEvents();
      showToast('Event deleted.', 'success');
      setEventToDelete(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete event.';
      setDeleteError(msg);
      showToast(msg, 'error');
    } finally {
      deletingRef.current = false;
      setIsDeleting(false);
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredEvents = events.filter((ev) => {
    const matchesStatus = statusFilter === 'all' || ev.status === statusFilter;
    const matchesSearch =
      !normalizedQuery ||
      ev.name.toLowerCase().includes(normalizedQuery) ||
      (ev.location || '').toLowerCase().includes(normalizedQuery) ||
      ev.event_type.toLowerCase().includes(normalizedQuery);
    return matchesStatus && matchesSearch;
  });

  return (
    <div className={`${APP_CONTAINER_CLASS} space-y-6`}>
      <PageHeader
        title="My Events"
        subtitle="Select an event to open its dashboard, or create a new plan."
        actions={
          <Button type="button" size="sm" onClick={() => setIsModalOpen(true)}>
            <Plus size={14} aria-hidden="true" />
            Create event
          </Button>
        }
      />

      {eventsError && <ErrorState message={eventsError} onRetry={() => refreshEvents()} />}

      {loading && events.length === 0 ? (
        <LoadingState message="Loading your events..." />
      ) : events.length === 0 && !eventsError ? (
        <EmptyState
          title="No events created yet"
          description="Create an event manually or generate a three-agent draft to begin tracking budgets, deadlines and vendors."
          action={
            <Button type="button" onClick={() => setIsModalOpen(true)}>
              <Plus size={14} aria-hidden="true" />
              Create first event
            </Button>
          }
        />
      ) : (
        events.length > 0 && (
          <Card className="p-5 space-y-4">
            {/* Search and Filter Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b-2 border-[#1F1A17]">
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
                <div className="flex-1 max-w-md">
                  <label htmlFor="events-search" className="sr-only">
                    Search events
                  </label>
                  <Input
                    id="events-search"
                    type="search"
                    placeholder="Search by event name, location or type..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <div className="w-full sm:w-44">
                  <label htmlFor="events-status-filter" className="sr-only">
                    Filter by status
                  </label>
                  <Select
                    id="events-status-filter"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="all">All statuses</option>
                    <option value="active">Active</option>
                    <option value="draft">Draft</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </Select>
                </div>
              </div>

              <span className="font-retro-mono text-xs font-bold text-[#4D433C] shrink-0">
                Showing {filteredEvents.length} of {events.length}
              </span>
            </div>

            {filteredEvents.length === 0 ? (
              <EmptyState
                title="No matching events"
                description="Clear the search filter or status filter to view all events."
                action={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <>
                {/* Mobile Stacked List */}
                <ul className="md:hidden divide-y divide-[#1F1A17]/20">
                  {filteredEvents.map((ev) => {
                    const isActive = ev.id === activeEventId;
                    const isFeasible = ev.feasibility_status === 'feasible';
                    return (
                      <li key={ev.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <p className="font-retro-body text-base font-bold text-[#1F1A17] break-words">
                              {ev.name}
                            </p>
                            <p className="font-retro-mono text-xs text-[#4D433C]">
                              {formatDate(ev.event_date)} ({ev.days_remaining}d left) ·{' '}
                              {ev.location || 'Location TBA'}
                            </p>
                          </div>
                          <Badge
                            variant={isFeasible ? 'success' : 'destructive'}
                            font="mono"
                            className="shrink-0"
                          >
                            {ev.feasibility_status}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {(ev.description?.includes('DEMO DATA') || ev.description?.includes('Sample data')) && (
                            <Badge variant="secondary" font="mono">
                              DEMO DATA
                            </Badge>
                          )}
                          {isActive && (
                            <Badge variant="default" font="mono">
                              Active workspace
                            </Badge>
                          )}
                          <Badge variant="outline" font="mono">
                            {ev.event_type.replace('_', ' ')}
                          </Badge>
                          <Badge variant="outline" font="mono">
                            {ev.planning_mode === 'manual' ? 'Manual' : 'AI draft'}
                          </Badge>
                          <Badge variant="outline" font="mono">
                            {ev.status}
                          </Badge>
                        </div>

                        <div className="flex items-center justify-between gap-2 font-stat-value text-sm">
                          <span>{ev.guest_count} guests</span>
                          <strong>{formatINR(ev.total_budget)}</strong>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <Button
                            type="button"
                            variant={isActive ? 'secondary' : 'default'}
                            size="sm"
                            onClick={() => handleSelectEvent(ev.id)}
                          >
                            {isActive ? 'Open dashboard' : 'Select event'}
                          </Button>
                          <button
                            type="button"
                            aria-label={`Delete ${ev.name}`}
                            onClick={() => {
                              setDeleteError(null);
                              setEventToDelete(ev);
                            }}
                            className="p-2 border-2 border-[#1F1A17] bg-[#F3E9D7] text-[#1F1A17] hover:bg-[#D93A2B] hover:text-[#FBF5E9] cursor-pointer"
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {/* Desktop Comparable Table */}
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Event</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Location &amp; Guests</TableHead>
                        <TableHead className="text-right">Budget</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredEvents.map((ev) => {
                        const isActive = ev.id === activeEventId;
                        const isFeasible = ev.feasibility_status === 'feasible';
                        return (
                          <TableRow key={ev.id}>
                            <TableCell>
                              <div className="space-y-1 max-w-xs">
                                <span className="font-bold text-[#1F1A17] block">
                                  {ev.name}
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge variant="outline" font="mono">
                                    {ev.event_type.replace('_', ' ')}
                                  </Badge>
                                  <Badge variant="outline" font="mono">
                                    {ev.planning_mode === 'manual' ? 'Manual' : 'Three-agent'}
                                  </Badge>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="font-retro-body text-sm whitespace-nowrap tabular-nums">
                              <span className="font-bold block">{formatDate(ev.event_date)}</span>
                              <span className="text-xs font-medium text-[#4D433C]">
                                {ev.days_remaining}d left
                              </span>
                            </TableCell>
                            <TableCell>
                              <span className="font-medium block">
                                {ev.location || 'Location TBA'}
                              </span>
                              <span className="font-retro-body text-[13px] font-medium text-[#4D433C] tabular-nums">
                                {ev.guest_count} guests
                              </span>
                            </TableCell>
                            <TableCell className="text-right font-stat-value font-bold whitespace-nowrap">
                              {formatINR(ev.total_budget)}
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {(ev.description?.includes('DEMO DATA') || ev.description?.includes('Sample data')) && (
                                  <Badge variant="secondary" font="mono">
                                    DEMO DATA
                                  </Badge>
                                )}
                                {isActive && (
                                  <Badge variant="default" font="mono">
                                    Selected
                                  </Badge>
                                )}
                                <Badge variant={isFeasible ? 'success' : 'destructive'} font="mono">
                                  {ev.feasibility_status}
                                </Badge>
                                <Badge variant="outline" font="mono">
                                  {ev.status}
                                </Badge>
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="inline-flex items-center gap-2">
                                <Button
                                  type="button"
                                  variant={isActive ? 'secondary' : 'outline'}
                                  size="sm"
                                  onClick={() => handleSelectEvent(ev.id)}
                                >
                                  {isActive ? 'Dashboard' : 'Open'}
                                </Button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${ev.name}`}
                                  onClick={() => {
                                    setDeleteError(null);
                                    setEventToDelete(ev);
                                  }}
                                  className="p-2 border-2 border-[#1F1A17] bg-[#F3E9D7] text-[#1F1A17] hover:bg-[#D93A2B] hover:text-[#FBF5E9] cursor-pointer"
                                >
                                  <Trash2 size={14} aria-hidden="true" />
                                </button>
                              </div>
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
        )
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(eventToDelete)}
        onClose={() => {
          if (!isDeleting) {
            setEventToDelete(null);
            setDeleteError(null);
          }
        }}
        title="Delete event"
        description={
          eventToDelete
            ? `Permanently delete "${eventToDelete.name}" along with all tasks, budget items, vendors and saved plan history?`
            : undefined
        }
      >
        <div className="space-y-4">
          {deleteError && <ErrorState message={deleteError} />}
          <div className="flex justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              disabled={isDeleting}
              onClick={() => setEventToDelete(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeleting}
              onClick={handleConfirmDelete}
            >
              {isDeleting ? 'Deleting...' : 'Delete event'}
            </Button>
          </div>
        </div>
      </Dialog>

      <CreateEventModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onCreated={() => refreshEvents()}
      />
    </div>
  );
}
