import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useApp } from '../context/AppContext';
import api from '../api/client';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Dialog } from '@/components/ui/8bit/dialog';
import { Input } from '@/components/ui/8bit/input';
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
import { formatINR } from '../utils/format';

const CHART_COLORS = ['#FF6B35', '#B8A1FF', '#A8D5A2', '#1F1A17', '#4D433C', '#D93A2B', '#EADEC9'];

interface BudgetCategoryRow {
  id: string;
  name: string;
  allocated_amount: number;
  actual_spent?: number;
  is_mandatory?: boolean;
  is_fixed?: boolean;
}

interface ExpenseRow {
  id: string;
  name: string;
  category_id?: string | null;
  vendor_name?: string | null;
  estimated_cost: number;
  actual_cost?: number | null;
  is_paid: boolean;
}

export default function Budget() {
  const { activeEvent, activeEventId, refreshActiveEvent } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [budgetData, setBudgetData] = useState<any>(null);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Add Category dialog
  const [showCatDialog, setShowCatDialog] = useState(false);
  const [catName, setCatName] = useState('');
  const [catAmount, setCatAmount] = useState('');
  const [catMandatory, setCatMandatory] = useState(false);
  const [catFixed, setCatFixed] = useState(false);
  const [catError, setCatError] = useState<string | null>(null);
  const [catSubmitting, setCatSubmitting] = useState(false);

  // Add Expense dialog
  const [showExpDialog, setShowExpDialog] = useState(false);
  const [expName, setExpName] = useState('');
  const [expEst, setExpEst] = useState('');
  const [expAct, setExpAct] = useState('');
  const [expCatId, setExpCatId] = useState('');
  const [expVendor, setExpVendor] = useState('');
  const [expPaid, setExpPaid] = useState(false);
  const [expError, setExpError] = useState<string | null>(null);
  const [expSubmitting, setExpSubmitting] = useState(false);

  // Delete confirmation dialog
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'category' | 'expense';
    id: string;
    name: string;
  } | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  const mutatingRef = useRef(false);

  const loadBudget = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [b, exps] = await Promise.all([
        api.getBudget(activeEventId),
        api.listExpenses(activeEventId),
      ]);
      setBudgetData(b);
      setExpenses(Array.isArray(exps) ? exps : []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load budget data.';
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, [activeEventId]);

  useEffect(() => {
    loadBudget();
  }, [loadBudget]);

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEventId || mutatingRef.current) return;
    const amt = Number(catAmount);
    if (!catName.trim()) {
      setCatError('Enter a category name.');
      return;
    }
    if (!Number.isFinite(amt) || amt < 0 || catAmount === '') {
      setCatError('Enter a valid non-negative allocation amount.');
      return;
    }

    setCatError(null);
    mutatingRef.current = true;
    setCatSubmitting(true);
    try {
      await api.createCategory(activeEventId, {
        name: catName.trim(),
        allocated_amount: amt,
        is_mandatory: catMandatory,
        is_fixed: catFixed,
      });
      setShowCatDialog(false);
      setCatName('');
      setCatAmount('');
      setCatMandatory(false);
      setCatFixed(false);
      showToast('Budget category added.', 'success');
      await loadBudget();
      refreshActiveEvent();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to add category.';
      setCatError(msg);
    } finally {
      mutatingRef.current = false;
      setCatSubmitting(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEventId || mutatingRef.current) return;
    const est = Number(expEst);
    if (!expName.trim()) {
      setExpError('Enter an expense item name.');
      return;
    }
    if (expEst === '' || !Number.isFinite(est) || est < 0) {
      setExpError('Enter a valid non-negative estimated cost.');
      return;
    }
    const act = expAct === '' ? undefined : Number(expAct);
    if (act !== undefined && (!Number.isFinite(act) || act < 0)) {
      setExpError('Actual cost must be zero or greater.');
      return;
    }

    setExpError(null);
    mutatingRef.current = true;
    setExpSubmitting(true);
    try {
      await api.createExpense(activeEventId, {
        name: expName.trim(),
        estimated_cost: est,
        actual_cost: act,
        category_id: expCatId || undefined,
        vendor_name: expVendor.trim() || undefined,
        is_paid: expPaid,
      });
      setShowExpDialog(false);
      setExpName('');
      setExpEst('');
      setExpAct('');
      setExpCatId('');
      setExpVendor('');
      setExpPaid(false);
      showToast('Expense recorded.', 'success');
      await loadBudget();
      refreshActiveEvent();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to add expense.';
      setExpError(msg);
    } finally {
      mutatingRef.current = false;
      setExpSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!activeEventId || !deleteTarget || mutatingRef.current) return;
    mutatingRef.current = true;
    setDeleteSubmitting(true);
    setActionError(null);
    try {
      if (deleteTarget.type === 'category') {
        await api.deleteCategory(activeEventId, deleteTarget.id);
        showToast('Category deleted.', 'success');
      } else {
        await api.deleteExpense(activeEventId, deleteTarget.id);
        showToast('Expense deleted.', 'success');
      }
      setDeleteTarget(null);
      await loadBudget();
      refreshActiveEvent();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Delete failed.';
      setActionError(msg);
      showToast(msg, 'error');
      setDeleteTarget(null);
    } finally {
      mutatingRef.current = false;
      setDeleteSubmitting(false);
    }
  };

  const handleTogglePaid = async (exp: ExpenseRow) => {
    if (!activeEventId || mutatingRef.current) return;
    mutatingRef.current = true;
    setActionError(null);
    try {
      await api.updateExpense(activeEventId, exp.id, { is_paid: !exp.is_paid });
      await loadBudget();
      refreshActiveEvent();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update expense status.';
      setActionError(msg);
      showToast(msg, 'error');
    } finally {
      mutatingRef.current = false;
    }
  };

  if (!activeEvent) {
    return (
      <div className={APP_CONTAINER_CLASS}>
        <EmptyState
          title="No active event selected"
          description="Select an existing event or create one first to manage budget categories and track expenses."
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

  const categories: BudgetCategoryRow[] = budgetData?.categories || [];
  const totalBudget = activeEvent.total_budget || 0;
  const allocatedBudget = budgetData?.allocated_budget ?? 0;
  const actualExpenses = budgetData?.actual_expenses ?? 0;
  const vendorCommitments = budgetData?.vendor_commitments ?? 0;
  const unallocatedBudget = budgetData?.unallocated_budget ?? totalBudget - allocatedBudget;
  const unspentBudget = budgetData?.unspent_budget ?? totalBudget - actualExpenses - vendorCommitments;
  const cashRemaining = totalBudget - actualExpenses;

  const isOverAllocated = allocatedBudget > totalBudget;
  const isDeficit = unspentBudget < 0;
  const allocatedPct = totalBudget > 0 ? Math.round((allocatedBudget / totalBudget) * 100) : 0;

  const chartData = categories.map((c) => ({
    id: c.id,
    name: c.name,
    value: Number(c.allocated_amount) || 0,
    pct: totalBudget > 0 ? Math.round(((Number(c.allocated_amount) || 0) / totalBudget) * 100) : 0,
  }));

  return (
    <div className={`${APP_CONTAINER_CLASS} space-y-6`}>
      <PageHeader
        title="Budget"
        subtitle={`Categories, mandatory constraints and recorded expenses for ${activeEvent.name}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Button type="button" variant="outline" size="sm" onClick={() => setShowCatDialog(true)}>
              <Plus size={14} aria-hidden="true" />
              Add category
            </Button>
            <Button type="button" size="sm" onClick={() => setShowExpDialog(true)}>
              <Plus size={14} aria-hidden="true" />
              Add expense
            </Button>
          </div>
        }
      />

      {loadError && <ErrorState message={loadError} onRetry={loadBudget} />}
      {actionError && <ErrorState message={actionError} />}

      {loading && !budgetData ? (
        <LoadingState message="Loading budget breakdown..." />
      ) : (
        <>
          {/* Over-budget warnings */}
          {(isOverAllocated || isDeficit) && (
            <div
              role="alert"
              className="border-2 border-[#1F1A17] bg-[#FDE6E2] p-4 space-y-1 text-sm font-retro-body text-[#1F1A17]"
            >
              <p className="font-retro-mono text-xs font-bold uppercase text-[#D93A2B]">
                Over-budget warning
              </p>
              {isOverAllocated && (
                <p>
                  Allocated categories total {formatINR(allocatedBudget)}, which exceeds your{' '}
                  {formatINR(totalBudget)} ceiling by {formatINR(allocatedBudget - totalBudget)}.
                </p>
              )}
              {isDeficit && (
                <p>
                  Actual spend plus confirmed vendor commitments leave a {formatINR(unspentBudget)} deficit against the ceiling.
                </p>
              )}
            </div>
          )}

          {/* 1. Summary First: Ceiling, Allocated, Spent, Remaining */}
          <Card className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
              <h2 className="font-retro-body text-xl font-bold text-[#1F1A17] leading-none">
                Budget summary
              </h2>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-retro-body text-[13px] font-medium text-[#4D433C] tabular-nums">
                <span>
                  Unallocated:{' '}
                  <strong className={unallocatedBudget < 0 ? 'text-[#B42318]' : 'text-[#1F1A17]'}>
                    {formatINR(unallocatedBudget)}
                  </strong>
                </span>
                <span>
                  Vendor commitments: <strong className="text-[#1F1A17]">{formatINR(vendorCommitments)}</strong>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1">
                <span className="font-retro-body text-[13px] sm:text-sm font-medium text-[#4D433C] block">
                  Ceiling
                </span>
                <p className="font-stat-value text-[28px] sm:text-[32px] font-bold leading-tight text-[#1F1A17]">
                  {formatINR(totalBudget)}
                </p>
                <p className="font-retro-body text-[13px] font-medium text-[#4D433C]">Authorized budget cap</p>
              </div>

              <div className="space-y-1">
                <span className="font-retro-body text-[13px] sm:text-sm font-medium text-[#4D433C] block">
                  Allocated
                </span>
                <p className={`font-stat-value text-[28px] sm:text-[32px] font-bold leading-tight ${isOverAllocated ? 'text-[#B42318]' : 'text-[#1F1A17]'}`}>
                  {formatINR(allocatedBudget)}
                </p>
                <p className="font-retro-body text-[13px] font-medium text-[#4D433C] tabular-nums">
                  {allocatedPct}% of ceiling
                </p>
              </div>

              <div className="space-y-1">
                <span className="font-retro-body text-[13px] sm:text-sm font-medium text-[#4D433C] block">
                  Spent
                </span>
                <p className="font-stat-value text-[28px] sm:text-[32px] font-bold leading-tight text-[#1F1A17]">
                  {formatINR(actualExpenses)}
                </p>
                <p className="font-retro-body text-[13px] font-medium text-[#4D433C] tabular-nums">
                  {expenses.length} recorded item{expenses.length === 1 ? '' : 's'}
                </p>
              </div>

              <div className="space-y-1">
                <span className="font-retro-body text-[13px] sm:text-sm font-medium text-[#4D433C] block">
                  Remaining
                </span>
                <p className={`font-stat-value text-[28px] sm:text-[32px] font-bold leading-tight ${isDeficit ? 'text-[#B42318]' : 'text-[#1F1A17]'}`}>
                  {formatINR(unspentBudget)}
                </p>
                <p className="font-retro-body text-[13px] font-medium text-[#4D433C] tabular-nums">
                  Cash left: {formatINR(cashRemaining)}
                </p>
              </div>
            </div>
          </Card>

          {/* 2. Categories Table & Distribution Chart with Text Alternative */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <Card className="lg:col-span-7 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
                <div>
                  <h2 className="font-retro-body text-xl font-bold text-[#1F1A17] leading-none">
                    Categories ({categories.length})
                  </h2>
                  <p className="font-retro-body text-[13px] font-medium text-[#4D433C] tabular-nums mt-1">
                    {unallocatedBudget > 0
                      ? `${formatINR(unallocatedBudget)} unallocated below ceiling`
                      : unallocatedBudget < 0
                      ? `Over-allocated by ${formatINR(Math.abs(unallocatedBudget))}`
                      : 'Fully allocated against ceiling'}
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => setShowCatDialog(true)}>
                  Add category
                </Button>
              </div>

              {categories.length === 0 ? (
                <EmptyState
                  title="No budget categories yet"
                  description="Add categories to divide your event budget ceiling and mark mandatory expenses."
                  action={
                    <Button type="button" size="sm" onClick={() => setShowCatDialog(true)}>
                      Add first category
                    </Button>
                  }
                />
              ) : (
                <>
                  {/* Mobile stacked category list */}
                  <ul className="md:hidden divide-y divide-[#1F1A17]/20">
                    {categories.map((cat) => {
                      const pct =
                        totalBudget > 0
                          ? Math.min(100, Math.max(0, Math.round((cat.allocated_amount / totalBudget) * 100)))
                          : 0;
                      const spent = Number(cat.actual_spent ?? 0);
                      return (
                        <li key={cat.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <p className="font-retro-body text-sm font-bold text-[#1F1A17] break-words">
                                {cat.name}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {cat.is_mandatory && (
                                  <Badge variant="destructive" font="mono">
                                    Mandatory
                                  </Badge>
                                )}
                                {cat.is_fixed && (
                                  <Badge variant="secondary" font="mono">
                                    Fixed
                                  </Badge>
                                )}
                                {!cat.is_mandatory && !cat.is_fixed && (
                                  <Badge variant="outline" font="mono">
                                    Variable
                                  </Badge>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              aria-label={`Delete ${cat.name}`}
                              onClick={() =>
                                setDeleteTarget({ type: 'category', id: cat.id, name: cat.name })
                              }
                              className="p-1.5 border-2 border-[#1F1A17] bg-[#F3E9D7] text-[#1F1A17] hover:bg-[#D93A2B] hover:text-[#FBF5E9] cursor-pointer shrink-0"
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-2 font-retro-body text-[13px] tabular-nums">
                            <div>
                              <span className="text-xs font-medium text-[#4D433C] block">Allocated</span>
                              <span className="font-stat-value font-bold text-[#1F1A17]">
                                {formatINR(cat.allocated_amount)} ({pct}%)
                              </span>
                            </div>
                            <div>
                              <span className="text-xs font-medium text-[#4D433C] block">Spent</span>
                              <span className="font-stat-value text-[#1F1A17]">{formatINR(spent)}</span>
                            </div>
                          </div>

                          <Progress
                            value={pct}
                            variant="retro"
                            progressBg={cat.allocated_amount > totalBudget ? 'bg-[#D93A2B]' : 'bg-[#FF6B35]'}
                            aria-label={`${cat.name}: ${pct}%`}
                          />
                        </li>
                      );
                    })}
                  </ul>

                  {/* Desktop category table */}
                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Category</TableHead>
                          <TableHead>Rule</TableHead>
                          <TableHead className="text-right">Allocated</TableHead>
                          <TableHead className="text-right">Spent</TableHead>
                          <TableHead>Share</TableHead>
                          <TableHead className="text-right">Remove</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {categories.map((cat) => {
                          const pct =
                            totalBudget > 0
                              ? Math.min(100, Math.max(0, Math.round((cat.allocated_amount / totalBudget) * 100)))
                              : 0;
                          const spent = Number(cat.actual_spent ?? 0);
                          return (
                            <TableRow key={cat.id}>
                              <TableCell className="font-bold">{cat.name}</TableCell>
                              <TableCell>
                                <div className="flex flex-wrap gap-1">
                                  {cat.is_mandatory && (
                                    <Badge variant="destructive" font="mono">
                                      Mandatory
                                    </Badge>
                                  )}
                                  {cat.is_fixed && (
                                    <Badge variant="secondary" font="mono">
                                      Fixed
                                    </Badge>
                                  )}
                                  {!cat.is_mandatory && !cat.is_fixed && (
                                    <Badge variant="outline" font="mono">
                                      Variable
                                    </Badge>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-stat-value font-bold whitespace-nowrap">
                                {formatINR(cat.allocated_amount)}
                              </TableCell>
                              <TableCell className="text-right font-stat-value whitespace-nowrap">
                                {formatINR(spent)}
                              </TableCell>
                              <TableCell className="min-w-28">
                                <div className="space-y-1">
                                  <Progress
                                    value={pct}
                                    variant="retro"
                                    progressBg={cat.allocated_amount > totalBudget ? 'bg-[#D93A2B]' : 'bg-[#FF6B35]'}
                                    aria-label={`${cat.name}: ${pct}%`}
                                  />
                                  <span className="font-retro-body text-xs font-medium text-[#4D433C] tabular-nums block">
                                    {pct}% of cap
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell className="text-right">
                                <button
                                  type="button"
                                  aria-label={`Delete ${cat.name}`}
                                  onClick={() =>
                                    setDeleteTarget({ type: 'category', id: cat.id, name: cat.name })
                                  }
                                  className="p-1.5 border-2 border-[#1F1A17] bg-[#F3E9D7] text-[#1F1A17] hover:bg-[#D93A2B] hover:text-[#FBF5E9] cursor-pointer"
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

            {/* Chart + Explicit Text Alternative */}
            <Card className="lg:col-span-5 p-5 space-y-4">
              <div className="pb-3 border-b-2 border-[#1F1A17]">
                <h2 className="font-retro-body text-xl font-bold text-[#1F1A17] leading-none">
                  Allocation chart
                </h2>
                <p className="font-retro-body text-[13px] font-medium text-[#4D433C] mt-1">
                  Visual distribution with exact rupee and share text breakdown below.
                </p>
              </div>

              {chartData.length === 0 ? (
                <p className="font-retro-body text-sm text-[#4D433C] py-8 text-center">
                  No category allocations to chart yet.
                </p>
              ) : (
                <>
                  <div className="h-56 w-full" aria-hidden="true">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={chartData}
                          cx="50%"
                          cy="50%"
                          innerRadius={48}
                          outerRadius={80}
                          paddingAngle={2}
                          dataKey="value"
                          stroke="#1F1A17"
                          strokeWidth={2}
                          isAnimationActive={false}
                        >
                          {chartData.map((entry, idx) => (
                            <Cell
                              key={entry.id}
                              fill={CHART_COLORS[idx % CHART_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip formatter={(val: any) => formatINR(Number(val))} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Text alternative for chart data */}
                  <div role="region" aria-label="Budget share text breakdown" className="border-t-2 border-[#1F1A17] pt-3 space-y-2">
                    <p className="font-retro-body text-xs font-bold uppercase text-[#1F1A17]">
                      Share breakdown (text summary)
                    </p>
                    <ul className="divide-y divide-[#1F1A17]/20">
                      {chartData.map((item, idx) => (
                        <li
                          key={item.id}
                          className="py-1.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              aria-hidden="true"
                              className="w-3 h-3 border border-[#1F1A17] shrink-0"
                              style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                            />
                            <span className="font-retro-body font-medium text-[#1F1A17] break-words">
                              {item.name}
                            </span>
                          </div>
                          <span className="font-stat-value font-bold text-[#1F1A17] shrink-0 whitespace-nowrap">
                            {formatINR(item.value)} ({item.pct}%)
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
            </Card>
          </div>

          {/* 3. Recorded Expenses */}
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
              <div>
                <h2 className="font-retro-body text-xl font-bold text-[#1F1A17] leading-none">
                  Expenses ({expenses.length})
                </h2>
                <p className="font-retro-body text-[13px] font-medium text-[#4D433C] mt-1">
                  Track quoted vs actual bills and mark disbursements paid.
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setShowExpDialog(true)}>
                Add expense
              </Button>
            </div>

            {expenses.length === 0 ? (
              <EmptyState
                title="No expenses recorded yet"
                description="Add vendor invoices or receipts here to track actual spending against your budget ceiling."
                action={
                  <Button type="button" size="sm" onClick={() => setShowExpDialog(true)}>
                    Add first expense
                  </Button>
                }
              />
            ) : (
              <>
                <ul className="md:hidden divide-y divide-[#1F1A17]/20">
                  {expenses.map((exp) => (
                    <li key={exp.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-retro-body text-sm font-bold text-[#1F1A17] break-words">
                            {exp.name}
                          </p>
                          <p className="font-retro-body text-[13px] font-medium text-[#4D433C]">
                            Vendor: {exp.vendor_name || 'Unassigned'}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Delete ${exp.name}`}
                          onClick={() =>
                            setDeleteTarget({ type: 'expense', id: exp.id, name: exp.name })
                          }
                          className="p-1.5 border-2 border-[#1F1A17] bg-[#F3E9D7] text-[#1F1A17] hover:bg-[#D93A2B] hover:text-[#FBF5E9] cursor-pointer shrink-0"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 font-stat-value text-[13px]">
                        <div>
                          <span className="text-[#4D433C]">Est: </span>
                          <strong>{formatINR(exp.estimated_cost)}</strong>
                          {exp.actual_cost !== null && exp.actual_cost !== undefined && (
                            <>
                              <span className="text-[#4D433C]"> · Actual: </span>
                              <strong>{formatINR(exp.actual_cost)}</strong>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleTogglePaid(exp)}
                          className={`border-2 border-[#1F1A17] px-2.5 py-1 font-retro-mono text-xs font-bold uppercase cursor-pointer ${
                            exp.is_paid ? 'bg-[#A8D5A2] text-[#1F1A17]' : 'bg-[#EADEC9] text-[#1F1A17]'
                          }`}
                        >
                          {exp.is_paid ? 'Paid' : 'Pending'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Expense</TableHead>
                        <TableHead>Vendor</TableHead>
                        <TableHead className="text-right">Estimated</TableHead>
                        <TableHead className="text-right">Actual</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Remove</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {expenses.map((exp) => (
                        <TableRow key={exp.id}>
                          <TableCell className="font-bold">{exp.name}</TableCell>
                          <TableCell className="text-[#4D433C]">
                            {exp.vendor_name || 'Unassigned'}
                          </TableCell>
                          <TableCell className="text-right font-retro-mono whitespace-nowrap">
                            {formatINR(exp.estimated_cost)}
                          </TableCell>
                          <TableCell className="text-right font-retro-mono font-bold whitespace-nowrap">
                            {exp.actual_cost !== null && exp.actual_cost !== undefined
                              ? formatINR(exp.actual_cost)
                              : 'Not recorded'}
                          </TableCell>
                          <TableCell>
                            <button
                              type="button"
                              onClick={() => handleTogglePaid(exp)}
                              className={`border-2 border-[#1F1A17] px-2.5 py-1 font-retro-mono text-xs font-bold uppercase cursor-pointer ${
                                exp.is_paid ? 'bg-[#A8D5A2] text-[#1F1A17]' : 'bg-[#EADEC9] text-[#1F1A17]'
                              }`}
                            >
                              {exp.is_paid ? 'Paid' : 'Pending'}
                            </button>
                          </TableCell>
                          <TableCell className="text-right">
                            <button
                              type="button"
                              aria-label={`Delete ${exp.name}`}
                              onClick={() =>
                                setDeleteTarget({ type: 'expense', id: exp.id, name: exp.name })
                              }
                              className="p-1.5 border-2 border-[#1F1A17] bg-[#F3E9D7] text-[#1F1A17] hover:bg-[#D93A2B] hover:text-[#FBF5E9] cursor-pointer"
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </Card>
        </>
      )}

      {/* Dialog: Add Category */}
      <Dialog
        open={showCatDialog}
        onClose={() => {
          setShowCatDialog(false);
          setCatError(null);
        }}
        title="Add budget category"
        description="Define a spending bucket and mark whether it is protected during replanning."
      >
        <form noValidate onSubmit={handleAddCategory} className="space-y-4">
          {catError && <ErrorState message={catError} />}

          <div className="space-y-1.5">
            <label
              htmlFor="budget-cat-name"
              className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
            >
              Category name
            </label>
            <Input
              id="budget-cat-name"
              type="text"
              placeholder="Photography and video"
              value={catName}
              disabled={catSubmitting}
              onChange={(e) => {
                setCatName(e.target.value);
                setCatError(null);
              }}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="budget-cat-amount"
              className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
            >
              Allocated amount (INR ₹)
            </label>
            <Input
              id="budget-cat-amount"
              type="number"
              min="0"
              value={catAmount}
              disabled={catSubmitting}
              onChange={(e) => {
                setCatAmount(e.target.value);
                setCatError(null);
              }}
            />
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 cursor-pointer font-retro-body text-xs font-medium text-[#1F1A17]">
              <input
                type="checkbox"
                checked={catMandatory}
                disabled={catSubmitting}
                onChange={(e) => setCatMandatory(e.target.checked)}
                className="w-4 h-4 accent-[#FF6B35]"
              />
              <span>Mandatory expense (cannot be dropped during replanning)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer font-retro-body text-xs font-medium text-[#1F1A17]">
              <input
                type="checkbox"
                checked={catFixed}
                disabled={catSubmitting}
                onChange={(e) => setCatFixed(e.target.checked)}
                className="w-4 h-4 accent-[#FF6B35]"
              />
              <span>Fixed cost (cannot scale down proportionally)</span>
            </label>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t-2 border-[#1F1A17]">
            <Button
              type="button"
              variant="outline"
              disabled={catSubmitting}
              onClick={() => setShowCatDialog(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={catSubmitting}>
              {catSubmitting ? 'Saving...' : 'Save category'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Dialog: Add Expense */}
      <Dialog
        open={showExpDialog}
        onClose={() => {
          setShowExpDialog(false);
          setExpError(null);
        }}
        title="Add expense item"
        description="Record an estimated quote or paid invoice against this event."
      >
        <form noValidate onSubmit={handleAddExpense} className="space-y-4">
          {expError && <ErrorState message={expError} />}

          <div className="space-y-1.5">
            <label
              htmlFor="budget-exp-name"
              className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
            >
              Expense name
            </label>
            <Input
              id="budget-exp-name"
              type="text"
              placeholder="Stage lighting deposit"
              value={expName}
              disabled={expSubmitting}
              onChange={(e) => {
                setExpName(e.target.value);
                setExpError(null);
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="budget-exp-est"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Estimated cost (₹)
              </label>
              <Input
                id="budget-exp-est"
                type="number"
                min="0"
                value={expEst}
                disabled={expSubmitting}
                onChange={(e) => {
                  setExpEst(e.target.value);
                  setExpError(null);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="budget-exp-act"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Actual cost (₹, optional)
              </label>
              <Input
                id="budget-exp-act"
                type="number"
                min="0"
                value={expAct}
                disabled={expSubmitting}
                onChange={(e) => {
                  setExpAct(e.target.value);
                  setExpError(null);
                }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="budget-exp-cat"
              className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
            >
              Category (optional)
            </label>
            <Select
              id="budget-exp-cat"
              value={expCatId}
              disabled={expSubmitting}
              onChange={(e) => setExpCatId(e.target.value)}
            >
              <option value="">No category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="budget-exp-vendor"
              className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
            >
              Vendor name (optional)
            </label>
            <Input
              id="budget-exp-vendor"
              type="text"
              placeholder="Skyline Audio"
              value={expVendor}
              disabled={expSubmitting}
              onChange={(e) => setExpVendor(e.target.value)}
            />
          </div>

          <label className="flex items-center gap-2 cursor-pointer font-retro-body text-xs font-medium text-[#1F1A17]">
            <input
              type="checkbox"
              checked={expPaid}
              disabled={expSubmitting}
              onChange={(e) => setExpPaid(e.target.checked)}
              className="w-4 h-4 accent-[#FF6B35]"
            />
            <span>Mark as paid</span>
          </label>

          <div className="flex justify-end gap-2.5 pt-3 border-t-2 border-[#1F1A17]">
            <Button
              type="button"
              variant="outline"
              disabled={expSubmitting}
              onClick={() => setShowExpDialog(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={expSubmitting}>
              {expSubmitting ? 'Saving...' : 'Save expense'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Dialog: Delete Confirmation */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete ${deleteTarget?.type === 'category' ? 'category' : 'expense'}`}
        description={
          deleteTarget?.type === 'category'
            ? `Delete "${deleteTarget.name}" and any expenses linked exclusively to it?`
            : `Delete "${deleteTarget?.name || ''}" from the expense list?`
        }
      >
        <div className="flex justify-end gap-2.5">
          <Button
            type="button"
            variant="outline"
            disabled={deleteSubmitting}
            onClick={() => setDeleteTarget(null)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={deleteSubmitting}
            onClick={handleConfirmDelete}
          >
            {deleteSubmitting ? 'Deleting...' : 'Delete'}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
