import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import api from '../api/client';
import type { EventPlanDetails, TaskItem } from '../api/types';
import AgentWorkflowPanel from '../components/AgentWorkflowPanel';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Textarea } from '@/components/ui/8bit/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/8bit/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/8bit/tabs';
import { PageHeader } from '@/components/app/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/app/StateNotice';
import { useToast } from '@/components/app/ToastContext';
import { APP_CONTAINER_CLASS } from '../data/landingContent';
import { formatDate, formatINR } from '../utils/format';

type WorkspaceTab = 'replan' | 'agents' | 'history';

const REQUEST_TIMEOUT_MS = 45000;
const SLOW_BACKEND_MS = 8000;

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

export default function AIWorkspace() {
  const { activeEvent, activeEventId, refreshActiveEvent, refreshEvents } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get('tab');
  const activeTab: WorkspaceTab =
    tabParam === 'agents' ? 'agents' : tabParam === 'history' ? 'history' : 'replan';

  const setTab = (nextTab: WorkspaceTab) => {
    setSearchParams({ tab: nextTab });
  };

  const [prompt, setPrompt] = useState('');
  const [promptError, setPromptError] = useState<string | null>(null);
  const [preview, setPreview] = useState<any | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [planDetails, setPlanDetails] = useState<EventPlanDetails | null>(null);
  const [budgetSummary, setBudgetSummary] = useState<any>(null);
  const [tasks, setTasks] = useState<TaskItem[]>([]);

  const [initialLoading, setInitialLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [working, setWorking] = useState(false);
  const [workingLabel, setWorkingLabel] = useState('Working...');
  const [slowBackend, setSlowBackend] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<'preview' | 'accept' | null>(null);

  // Collapsible details
  const [showCompareTable, setShowCompareTable] = useState(true);
  const [showBudgetList, setShowBudgetList] = useState(true);
  const [showTaskList, setShowTaskList] = useState(true);

  const submittingRef = useRef(false);
  const activeSignalRef = useRef<{ cancelled: boolean } | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    if (!activeEventId) return;
    setInitialLoading(true);
    setLoadError(null);
    try {
      const [hist, details, budget, taskList] = await Promise.all([
        api.getPlanHistory(activeEventId),
        api.getPlanDetails(activeEventId).catch(() => null),
        api.getBudget(activeEventId).catch(() => null),
        api.listTasks(activeEventId).catch(() => []),
      ]);
      setHistory(Array.isArray(hist) ? hist : []);
      setPlanDetails(details);
      setBudgetSummary(budget);
      setTasks(Array.isArray(taskList) ? taskList : []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load workspace data.';
      setLoadError(msg);
    } finally {
      setInitialLoading(false);
    }
  }, [activeEventId]);

  useEffect(() => {
    setPreview(null);
    setActionError(null);
    setActionSuccess(null);
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  useEffect(() => {
    if (!working) {
      setSlowBackend(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setSlowBackend(true);
    }, SLOW_BACKEND_MS);
    return () => window.clearTimeout(timer);
  }, [working]);

  const handleCancelInFlight = () => {
    if (activeSignalRef.current) {
      activeSignalRef.current.cancelled = true;
    }
    submittingRef.current = false;
    setWorking(false);
    setSlowBackend(false);
    setActionError('Request cancelled. Your instruction was kept so you can retry.');
  };

  const runGeneratePreview = async (overridePrompt?: string) => {
    if (!activeEventId || submittingRef.current) return;
    const text = (overridePrompt ?? prompt).trim();
    if (!text) {
      setPromptError('Describe the budget, guest count or date change you want to preview.');
      return;
    }

    setPromptError(null);
    setActionSuccess(null);
    setActionError(null);
    setLastAction('preview');
    setWorkingLabel('Calculating replan preview...');
    setWorking(true);
    submittingRef.current = true;
    const signal = { cancelled: false };
    activeSignalRef.current = signal;

    try {
      const result = await withTimeout(
        api.previewReplan(activeEventId, { change_description: text }),
        REQUEST_TIMEOUT_MS,
        signal
      );
      setPreview(result);
      setShowCompareTable(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to calculate replan preview.';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      submittingRef.current = false;
      activeSignalRef.current = null;
      setWorking(false);
    }
  };

  const runAcceptReplan = async () => {
    if (!activeEventId || !preview?.preview_token || !preview.is_feasible || submittingRef.current) {
      return;
    }

    setActionSuccess(null);
    setActionError(null);
    setLastAction('accept');
    setWorkingLabel('Saving accepted plan revision...');
    setWorking(true);
    submittingRef.current = true;
    const signal = { cancelled: false };
    activeSignalRef.current = signal;

    try {
      const result = await withTimeout(
        api.acceptReplan(activeEventId, {
          preview_token: preview.preview_token,
          notes: 'Accepted via AI Workspace',
        }),
        REQUEST_TIMEOUT_MS,
        signal
      );
      const savedMsg = `Plan version ${result.version_number} saved.`;
      setActionSuccess(savedMsg);
      showToast(savedMsg, 'success');
      setPreview(null);
      setPrompt('');
      await loadWorkspaceData();
      await refreshActiveEvent();
      await refreshEvents();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save accepted revision.';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      submittingRef.current = false;
      activeSignalRef.current = null;
      setWorking(false);
    }
  };

  const handleRejectReplan = () => {
    setPreview(null);
    setActionError(null);
    setActionSuccess('Preview discarded. No event, budget or task data was modified.');
  };

  const handleRetryAction = () => {
    if (lastAction === 'accept') {
      runAcceptReplan();
    } else {
      runGeneratePreview();
    }
  };

  if (!activeEvent) {
    return (
      <div className={APP_CONTAINER_CLASS}>
        <EmptyState
          title="No active event selected"
          description="Select an existing event or create a new plan to run replanning previews and inspect the three-agent handoff."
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

  const financialBlocked = Boolean(
    preview?.financial_feasibility && !preview.financial_feasibility.is_feasible
  );
  const acceptanceBlocked = !preview?.is_feasible;

  const examplePrompts = [
    `Reduce budget from ${formatINR(activeEvent.total_budget)} to ${formatINR(Math.round(activeEvent.total_budget * 0.75))} and move the event 3 days earlier`,
    `Increase guests to ${activeEvent.guest_count + 50} and adjust catering capacity`,
    `Cut budget to ${formatINR(Math.round(activeEvent.total_budget * 0.4))}`,
  ];

  // Build unified Before / After category rows for Replan comparison table
  const originalCategories: Array<{
    id?: string;
    name: string;
    allocated_amount: number;
    is_mandatory?: boolean;
  }> = preview?.original_plan?.categories || [];

  const revisedCategories: Array<{
    id?: string;
    name: string;
    original_amount?: number;
    revised_amount: number;
    is_mandatory?: boolean;
  }> = preview?.revised_plan?.categories || [];

  const categoryComparisonRows = revisedCategories.map((revCat) => {
    const match = originalCategories.find(
      (orig) => (revCat.id && orig.id === revCat.id) || orig.name === revCat.name
    );
    const beforeAmt = Number(revCat.original_amount ?? match?.allocated_amount ?? 0);
    const afterAmt = Number(revCat.revised_amount ?? 0);
    const delta = afterAmt - beforeAmt;
    return {
      id: revCat.id || revCat.name,
      name: revCat.name,
      isMandatory: Boolean(revCat.is_mandatory ?? match?.is_mandatory),
      before: beforeAmt,
      after: afterAmt,
      delta,
    };
  });

  const feasibilityStatus = String(
    planDetails?.feasibility_status || activeEvent.feasibility_status || 'unknown'
  );

  return (
    <div className={`${APP_CONTAINER_CLASS} space-y-6`}>
      <PageHeader
        title="AI Workspace"
        subtitle={`Preview schedule and budget changes, review the three-agent handoff, or inspect version history for ${activeEvent.name}.`}
      />

      {loadError && <ErrorState message={loadError} onRetry={loadWorkspaceData} />}

      <Tabs value={activeTab} onValueChange={(v) => setTab(v as WorkspaceTab)} className="space-y-6">
        <TabsList className="w-fit max-w-full">
          <TabsTrigger value="replan">Replan preview</TabsTrigger>
          <TabsTrigger value="agents">Agent review</TabsTrigger>
          <TabsTrigger value="history">Version history ({history.length})</TabsTrigger>
        </TabsList>

        {/* Feedback Banners */}
        {actionSuccess && (
          <div
            role="status"
            className="border-2 border-[#1F1A17] bg-[#A8D5A2] p-4 font-retro-body text-sm font-semibold text-[#1F1A17]"
          >
            {actionSuccess}
          </div>
        )}

        {actionError && (
          <ErrorState message={actionError} onRetry={working ? undefined : handleRetryAction} />
        )}

        {/* TAB 1: Replan Preview */}
        <TabsContent value="replan" className="space-y-6">
          <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
              <div>
                <h2 className="font-pixel text-[22px] font-bold text-[#1F1A17] leading-none">
                  Request a plan change
                </h2>
                <p className="font-retro-body text-xs text-[#4D433C] mt-1">
                  Enter a budget, date or guest-count change. Nothing updates in your database until you review the preview and click Accept.
                </p>
              </div>
              <Badge variant="outline" font="mono" className="shrink-0 w-fit">
                Active: {formatINR(activeEvent.total_budget)}
              </Badge>
            </div>

            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                runGeneratePreview();
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="replan-instruction"
                  className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                >
                  Change instruction
                </label>
                <Textarea
                  id="replan-instruction"
                  rows={3}
                  disabled={working}
                  placeholder={`Reduce budget from ${formatINR(activeEvent.total_budget)} and move the event two days earlier`}
                  value={prompt}
                  onChange={(e) => {
                    setPrompt(e.target.value);
                    if (promptError) setPromptError(null);
                  }}
                  hasError={Boolean(promptError)}
                  aria-invalid={Boolean(promptError)}
                  aria-describedby={promptError ? 'replan-instruction-error' : undefined}
                />
                {promptError && (
                  <p id="replan-instruction-error" role="alert" className="font-retro-body text-xs font-semibold text-[#D93A2B]">
                    {promptError}
                  </p>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-retro-mono text-[11px] font-bold uppercase text-[#4D433C]">
                    Quick prompts:
                  </span>
                  {examplePrompts.map((example, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={working}
                      onClick={() => {
                        setPrompt(example);
                        setPromptError(null);
                      }}
                      className="border-2 border-[#1F1A17] bg-[#F3E9D7] hover:bg-[#EADEC9] px-2.5 py-1 text-left font-retro-body text-xs text-[#1F1A17] cursor-pointer disabled:opacity-50"
                    >
                      {example}
                    </button>
                  ))}
                </div>

                <Button type="submit" disabled={working} className="shrink-0">
                  {working ? 'Calculating preview...' : 'Calculate preview'}
                </Button>
              </div>
            </form>
          </Card>

          {/* Honest working state */}
          {working && (
            <div className="space-y-3">
              <LoadingState message={workingLabel} />
              {slowBackend && (
                <div className="border-2 border-[#1F1A17] bg-[#EADEC9] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="font-retro-body text-xs font-medium text-[#1F1A17]">
                    Still waiting on the server. Keep waiting or cancel without losing your instruction text.
                  </p>
                  <Button type="button" variant="outline" size="sm" onClick={handleCancelInFlight}>
                    Cancel wait
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Replan Preview: Verdict + Risks + Agent Workflow FIRST, then Before/After Diff */}
          {preview && !working && (
            <div className="space-y-6">
              {/* Verdict and Accept / Reject Controls */}
              <Card className="p-5 sm:p-6 space-y-4">
                <div className="bg-[#EADEC9] px-3.5 py-2.5 text-xs font-retro-body font-semibold text-[#1F1A17]">
                  Preview only: Your active event, budgets and task deadlines remain unchanged until you accept this revision.
                </div>

                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-3 border-b-2 border-[#1F1A17]">
                  <div className="space-y-1.5 min-w-0">
                    <h2 className="font-pixel text-[22px] font-bold text-[#1F1A17] leading-tight">
                      {preview.is_feasible ? 'Revision passes constraint checks' : 'Revision fails constraint checks'}
                    </h2>
                    <p className="font-retro-body text-sm text-[#4D433C] leading-relaxed">
                      {preview.explanation}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Badge variant={preview.is_feasible ? 'success' : 'destructive'} font="mono">
                        {preview.is_feasible ? 'Feasibility: Pass' : 'Feasibility: Blocked'}
                      </Badge>
                      <Badge variant={preview.is_ai_generated ? 'success' : 'secondary'} font="mono">
                        {preview.is_ai_generated ? 'Live model analysis' : 'Deterministic fallback'}
                      </Badge>
                    </div>
                    {financialBlocked && preview?.financial_feasibility && (
                      <p role="alert" className="font-retro-body text-xs font-bold text-[#D93A2B] pt-1">
                        Shortfall of {formatINR(preview.financial_feasibility.shortfall)}: minimum feasible budget is{' '}
                        {formatINR(preview.financial_feasibility.minimum_budget)} based on actual spend and confirmed vendors.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <Button type="button" variant="outline" disabled={working} onClick={handleRejectReplan}>
                      Discard preview
                    </Button>
                    <Button
                      type="button"
                      variant={acceptanceBlocked ? 'outline' : 'success'}
                      disabled={working || acceptanceBlocked}
                      onClick={runAcceptReplan}
                    >
                      {financialBlocked
                        ? 'Blocked: financial shortfall'
                        : acceptanceBlocked
                        ? 'Blocked: infeasible'
                        : 'Accept revision'}
                    </Button>
                  </div>
                </div>

                {/* Before vs After Summary */}
                <div className="space-y-2">
                  <p className="font-retro-mono text-xs font-bold uppercase text-[#1F1A17]">
                    Before vs after summary
                  </p>
                  <div className="sm:hidden divide-y divide-[#1F1A17]/20 border-t-2 border-[#1F1A17]/20">
                    {[
                      {
                        label: 'Total budget',
                        before: formatINR(preview.original_plan?.total_budget ?? 0),
                        after: formatINR(preview.revised_plan?.total_budget ?? 0),
                      },
                      {
                        label: 'Event date',
                        before: formatDate(preview.original_plan?.event_date),
                        after: formatDate(preview.revised_plan?.event_date),
                      },
                      {
                        label: 'Expected guests',
                        before: String(preview.original_plan?.guest_count ?? ''),
                        after: String(preview.revised_plan?.guest_count ?? ''),
                      },
                    ].map((row) => (
                      <div key={row.label} className="py-2.5 space-y-1">
                        <p className="font-retro-body text-xs font-bold text-[#1F1A17]">{row.label}</p>
                        <div className="grid grid-cols-2 gap-2 font-retro-mono text-xs">
                          <div>
                            <span className="block text-[10px] uppercase text-[#4D433C]">Before</span>
                            <span className="text-[#4D433C]">{row.before}</span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase text-[#4D433C]">After</span>
                            <span className="font-bold text-[#1F1A17]">{row.after}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="hidden sm:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Field</TableHead>
                          <TableHead>Before (Active)</TableHead>
                          <TableHead>After (Preview)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        <TableRow>
                          <TableCell className="font-bold">Total budget</TableCell>
                          <TableCell className="font-retro-mono">{formatINR(preview.original_plan?.total_budget ?? 0)}</TableCell>
                          <TableCell className="font-retro-mono font-bold">{formatINR(preview.revised_plan?.total_budget ?? 0)}</TableCell>
                        </TableRow>
                        <TableRow>
                          <TableCell className="font-bold">Event date</TableCell>
                          <TableCell className="font-retro-mono">{formatDate(preview.original_plan?.event_date)}</TableCell>
                          <TableCell className="font-retro-mono font-bold">{formatDate(preview.revised_plan?.event_date)}</TableCell>
                        </TableRow>
                        <TableRow>
                          <TableCell className="font-bold">Expected guests</TableCell>
                          <TableCell className="font-retro-mono">{preview.original_plan?.guest_count}</TableCell>
                          <TableCell className="font-retro-mono font-bold">{preview.revised_plan?.guest_count}</TableCell>
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </Card>

              {/* Highest-Severity Risks + Agent Handoff + Fallback Notice */}
              {preview.agent_workflow && (
                <AgentWorkflowPanel
                  workflow={preview.agent_workflow}
                  validation={preview.feasibility_details}
                  isAiGenerated={Boolean(preview.is_ai_generated)}
                  compact
                />
              )}

              {/* Before vs After Budget Categories */}
              {categoryComparisonRows.length > 0 && (
                <Card className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
                    <div>
                      <h3 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                        Category allocation comparison ({categoryComparisonRows.length})
                      </h3>
                      <p className="font-retro-mono text-xs text-[#4D433C] mt-1">
                        Mandatory costs remain locked while variable lines scale proportionally.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCompareTable((v) => !v)}
                      className="font-retro-mono text-xs font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] cursor-pointer"
                    >
                      {showCompareTable ? 'Hide table' : 'Show table'}
                    </button>
                  </div>

                  {showCompareTable && (
                    <>
                      <ul className="sm:hidden divide-y divide-[#1F1A17]/20">
                        {categoryComparisonRows.map((row) => (
                          <li key={row.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-retro-body text-sm font-bold text-[#1F1A17] break-words">
                                {row.name}
                              </span>
                              <Badge variant={row.isMandatory ? 'destructive' : 'outline'} font="mono" className="shrink-0">
                                {row.isMandatory ? 'Mandatory' : 'Variable'}
                              </Badge>
                            </div>
                            <div className="grid grid-cols-3 gap-2 font-retro-mono text-xs">
                              <div>
                                <span className="block text-[10px] uppercase text-[#4D433C]">Before</span>
                                <span className="text-[#4D433C]">{formatINR(row.before)}</span>
                              </div>
                              <div>
                                <span className="block text-[10px] uppercase text-[#4D433C]">After</span>
                                <span className="font-bold text-[#1F1A17]">{formatINR(row.after)}</span>
                              </div>
                              <div>
                                <span className="block text-[10px] uppercase text-[#4D433C]">Delta</span>
                                <span className="text-[#1F1A17]">
                                  {row.delta === 0
                                    ? '0'
                                    : `${row.delta > 0 ? '+' : '-'}${formatINR(Math.abs(row.delta))}`}
                                </span>
                              </div>
                            </div>
                          </li>
                        ))}
                      </ul>
                      <div className="hidden sm:block">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Category</TableHead>
                              <TableHead>Constraint</TableHead>
                              <TableHead className="text-right">Before</TableHead>
                              <TableHead className="text-right">After</TableHead>
                              <TableHead className="text-right">Delta</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {categoryComparisonRows.map((row) => (
                              <TableRow key={row.id}>
                                <TableCell className="font-bold">{row.name}</TableCell>
                                <TableCell>
                                  <Badge variant={row.isMandatory ? 'destructive' : 'outline'} font="mono">
                                    {row.isMandatory ? 'Mandatory' : 'Variable'}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-right font-retro-mono text-[#4D433C]">
                                  {formatINR(row.before)}
                                </TableCell>
                                <TableCell className="text-right font-retro-mono font-bold">
                                  {formatINR(row.after)}
                                </TableCell>
                                <TableCell className="text-right font-retro-mono">
                                  {row.delta === 0
                                    ? 'No change'
                                    : `${row.delta > 0 ? '+' : '-'}${formatINR(Math.abs(row.delta))}`}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </>
                  )}
                </Card>
              )}
            </div>
          )}
        </TabsContent>

        {/* TAB 2: Three-Agent Review & Current Plan */}
        <TabsContent value="agents" className="space-y-6">
          {initialLoading && !planDetails ? (
            <LoadingState message="Loading agent handoff and plan details..." />
          ) : (
            <>
              <Card className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b-2 border-[#1F1A17]">
                  <div className="space-y-1 min-w-0">
                    <h2 className="font-pixel text-[22px] font-bold text-[#1F1A17] leading-tight">
                      {planDetails?.theme || activeEvent.name}
                    </h2>
                    {(planDetails?.description || activeEvent.description) && (
                      <p className="font-retro-body text-sm text-[#4D433C] leading-relaxed">
                        {planDetails?.description || activeEvent.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Badge variant="outline" font="mono">
                      {activeEvent.planning_mode === 'manual' ? 'Manual plan' : 'Three-agent plan'}
                    </Badge>
                    <Badge
                      variant={feasibilityStatus === 'feasible' ? 'success' : 'destructive'}
                      font="mono"
                    >
                      Validation: {feasibilityStatus}
                    </Badge>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-retro-mono">
                  <div>
                    <span className="text-[11px] font-bold uppercase text-[#4D433C] block">Event date</span>
                    <span className="text-sm font-bold text-[#1F1A17]">{formatDate(activeEvent.event_date)}</span>
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase text-[#4D433C] block">Location</span>
                    <span className="text-sm font-bold text-[#1F1A17] break-words">{activeEvent.location}</span>
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase text-[#4D433C] block">Guests</span>
                    <span className="text-sm font-bold text-[#1F1A17]">{activeEvent.guest_count}</span>
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase text-[#4D433C] block">Allocated / Spent</span>
                    <span className="text-sm font-bold text-[#1F1A17]">
                      {formatINR(budgetSummary?.allocated_budget ?? activeEvent.allocated_budget)} /{' '}
                      {formatINR(budgetSummary?.actual_expenses ?? activeEvent.actual_expenses)}
                    </span>
                  </div>
                </div>
              </Card>

              {planDetails?.agent_workflow ? (
                <AgentWorkflowPanel
                  workflow={planDetails.agent_workflow}
                  validation={planDetails.validation}
                  isAiGenerated={planDetails.is_ai_generated}
                  estimatedNotice={planDetails.estimated_notice}
                />
              ) : (
                <Card className="p-5 font-retro-body text-sm text-[#4D433C]">
                  This event uses Manual mode without a multi-agent workflow trace. Deterministic budget and task dependency validation remain active.
                </Card>
              )}

              {/* Budget & Tasks Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                <Card className="p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
                    <div>
                      <h3 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                        Budget categories ({(budgetSummary?.categories || []).length})
                      </h3>
                      <p className="font-retro-mono text-xs text-[#4D433C] mt-1">
                        Ceiling: {formatINR(activeEvent.total_budget)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowBudgetList((v) => !v)}
                      className="font-retro-mono text-xs font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] cursor-pointer"
                    >
                      {showBudgetList ? 'Collapse' : 'Expand'}
                    </button>
                  </div>

                  {showBudgetList && (
                    <>
                      {(budgetSummary?.categories || []).length === 0 ? (
                        <p className="font-retro-body text-sm text-[#4D433C] py-2">
                          No budget categories configured yet.
                        </p>
                      ) : (
                        <ul className="divide-y divide-[#1F1A17]/20">
                          {(budgetSummary?.categories || []).map((cat: any) => (
                            <li
                              key={cat.id}
                              className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="font-retro-body text-sm font-bold text-[#1F1A17] break-words">
                                  {cat.name}
                                </p>
                                <p className="font-retro-mono text-xs text-[#4D433C]">
                                  {cat.is_mandatory ? 'Mandatory' : 'Variable'} · Paid {formatINR(cat.actual_spent)}
                                </p>
                              </div>
                              <span className="font-retro-mono text-sm font-bold text-[#1F1A17] shrink-0">
                                {formatINR(cat.allocated_amount)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                </Card>

                <Card className="p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
                    <div>
                      <h3 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                        Tasks and dependencies ({tasks.length})
                      </h3>
                      <p className="font-retro-mono text-xs text-[#4D433C] mt-1">
                        Scheduled execution sequence
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowTaskList((v) => !v)}
                      className="font-retro-mono text-xs font-bold text-[#1F1A17] underline underline-offset-4 hover:text-[#D93A2B] cursor-pointer"
                    >
                      {showTaskList ? 'Collapse' : 'Expand'}
                    </button>
                  </div>

                  {showTaskList && (
                    <>
                      {tasks.length === 0 ? (
                        <p className="font-retro-body text-sm text-[#4D433C] py-2">
                          No tasks created yet.
                        </p>
                      ) : (
                        <ul className="divide-y divide-[#1F1A17]/20">
                          {tasks.map((t) => {
                            const scheduled = planDetails?.validation?.scheduling?.schedule?.[t.id];
                            const depNames = (t.dependency_ids || [])
                              .map((id) => tasks.find((other) => other.id === id)?.name)
                              .filter(Boolean);
                            return (
                              <li key={t.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <span className="font-retro-body text-sm font-bold text-[#1F1A17] break-words">
                                    {t.name}
                                  </span>
                                  <Badge variant="outline" font="mono" className="shrink-0">
                                    {t.status}
                                  </Badge>
                                </div>
                                <p className="font-retro-mono text-xs text-[#4D433C]">
                                  {scheduled?.start_date && scheduled?.end_date
                                    ? `Window ${scheduled.start_date} to ${scheduled.end_date}`
                                    : t.due_date
                                    ? `Due ${formatDate(t.due_date)}`
                                    : 'No date assigned'}
                                </p>
                                {depNames.length > 0 && (
                                  <p className="font-retro-mono text-xs text-[#1F1A17]">
                                    Depends on: {depNames.join(', ')}
                                  </p>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </>
                  )}
                </Card>
              </div>
            </>
          )}
        </TabsContent>

        {/* TAB 3: Version History */}
        <TabsContent value="history" className="space-y-4">
          {initialLoading && history.length === 0 ? (
            <LoadingState message="Loading saved plan versions..." />
          ) : history.length === 0 ? (
            <EmptyState
              title="No saved plan versions yet"
              description="Accepted replan revisions and baseline snapshots will appear here in chronological order."
            />
          ) : (
            <Card className="p-5 space-y-4">
              <div className="pb-3 border-b-2 border-[#1F1A17]">
                <h2 className="font-pixel text-[22px] font-bold text-[#1F1A17] leading-none">
                  Saved plan versions ({history.length})
                </h2>
                <p className="font-retro-body text-xs text-[#4D433C] mt-1">
                  Accepted revisions create a new immutable version without overwriting earlier baselines.
                </p>
              </div>

              <ul className="sm:hidden divide-y divide-[#1F1A17]/20">
                {history.map((ver) => (
                  <li key={ver.id} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-retro-mono text-sm font-bold text-[#1F1A17]">
                        v{ver.version_number}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ver.is_active && (
                          <Badge variant="default" font="mono">
                            Active
                          </Badge>
                        )}
                        <Badge
                          variant={ver.feasibility_status === 'feasible' ? 'success' : 'destructive'}
                          font="mono"
                        >
                          {ver.feasibility_status}
                        </Badge>
                      </div>
                    </div>
                    <p className="font-retro-body text-sm text-[#1F1A17]">
                      {ver.change_summary || 'Baseline plan'}
                    </p>
                    <p className="font-retro-mono text-xs text-[#4D433C]">
                      {formatDate(ver.created_at)} · {ver.created_by}
                    </p>
                  </li>
                ))}
              </ul>
              <div className="hidden sm:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Version</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Summary</TableHead>
                      <TableHead>Saved</TableHead>
                      <TableHead>By</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.map((ver) => (
                      <TableRow key={ver.id}>
                        <TableCell className="font-retro-mono font-bold whitespace-nowrap">
                          v{ver.version_number}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {ver.is_active && (
                              <Badge variant="default" font="mono">
                                Active
                              </Badge>
                            )}
                            <Badge
                              variant={ver.feasibility_status === 'feasible' ? 'success' : 'destructive'}
                              font="mono"
                            >
                              {ver.feasibility_status}
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell className="font-retro-body">
                          {ver.change_summary || 'Baseline plan'}
                        </TableCell>
                        <TableCell className="font-retro-mono whitespace-nowrap">
                          {formatDate(ver.created_at)}
                        </TableCell>
                        <TableCell className="font-retro-mono whitespace-nowrap">
                          {ver.created_by}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
