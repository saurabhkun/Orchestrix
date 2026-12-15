import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import api from '../api/client';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Dialog } from '@/components/ui/8bit/dialog';
import { Input, Textarea } from '@/components/ui/8bit/input';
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

interface VendorRow {
  id: string;
  category: string;
  vendor_name?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  estimated_cost?: number | null;
  actual_cost?: number | null;
  booking_status: string;
  notes?: string | null;
}

const BOOKING_STATUS_OPTIONS = [
  { value: 'not_contacted', label: 'Not contacted' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'negotiating', label: 'Negotiating' },
  { value: 'booked', label: 'Booked' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'cancelled', label: 'Cancelled' },
];

function statusBadgeVariant(status: string): 'success' | 'default' | 'destructive' | 'outline' {
  if (status === 'confirmed' || status === 'booked') return 'success';
  if (status === 'negotiating' || status === 'contacted') return 'default';
  if (status === 'cancelled') return 'destructive';
  return 'outline';
}

export default function Vendors() {
  const { activeEvent, activeEventId, refreshActiveEvent } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Add / Edit Dialog state
  const [showFormDialog, setShowFormDialog] = useState(false);
  const [editingVendor, setEditingVendor] = useState<VendorRow | null>(null);
  const [category, setCategory] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [estimatedCost, setEstimatedCost] = useState('');
  const [actualCost, setActualCost] = useState('');
  const [bookingStatus, setBookingStatus] = useState('not_contacted');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete confirmation dialog state
  const [deleteTarget, setDeleteTarget] = useState<VendorRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const mutatingRef = useRef(false);

  const loadVendors = useCallback(async () => {
    if (!activeEventId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.listVendors(activeEventId);
      setVendors(Array.isArray(data) ? data : []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load vendors.';
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, [activeEventId]);

  useEffect(() => {
    loadVendors();
  }, [loadVendors]);

  const openAddDialog = () => {
    setEditingVendor(null);
    setCategory('');
    setVendorName('');
    setContactName('');
    setContactPhone('');
    setContactEmail('');
    setEstimatedCost('');
    setActualCost('');
    setBookingStatus('not_contacted');
    setNotes('');
    setFormError(null);
    setShowFormDialog(true);
  };

  const openEditDialog = (vendor: VendorRow) => {
    setEditingVendor(vendor);
    setCategory(vendor.category || '');
    setVendorName(vendor.vendor_name || '');
    setContactName(vendor.contact_name || '');
    setContactPhone(vendor.contact_phone || '');
    setContactEmail(vendor.contact_email || '');
    setEstimatedCost(
      vendor.estimated_cost !== null && vendor.estimated_cost !== undefined
        ? String(vendor.estimated_cost)
        : ''
    );
    setActualCost(
      vendor.actual_cost !== null && vendor.actual_cost !== undefined
        ? String(vendor.actual_cost)
        : ''
    );
    setBookingStatus(vendor.booking_status || 'not_contacted');
    setNotes(vendor.notes || '');
    setFormError(null);
    setShowFormDialog(true);
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEventId || mutatingRef.current) return;

    if (!category.trim()) {
      setFormError('Enter a service category.');
      return;
    }

    const est = estimatedCost === '' ? undefined : Number(estimatedCost);
    if (est !== undefined && (!Number.isFinite(est) || est < 0)) {
      setFormError('Estimated cost must be zero or greater.');
      return;
    }

    const act = actualCost === '' ? undefined : Number(actualCost);
    if (act !== undefined && (!Number.isFinite(act) || act < 0)) {
      setFormError('Actual cost must be zero or greater.');
      return;
    }

    setFormError(null);
    mutatingRef.current = true;
    setSaving(true);
    try {
      const payload = {
        category: category.trim(),
        vendor_name: vendorName.trim() || undefined,
        contact_name: contactName.trim() || undefined,
        contact_phone: contactPhone.trim() || undefined,
        contact_email: contactEmail.trim() || undefined,
        estimated_cost: est,
        actual_cost: act,
        booking_status: bookingStatus,
        notes: notes.trim() || undefined,
      };

      if (editingVendor) {
        await api.updateVendor(activeEventId, editingVendor.id, payload);
        showToast('Vendor updated.', 'success');
      } else {
        await api.createVendor(activeEventId, payload);
        showToast('Vendor added.', 'success');
      }

      setShowFormDialog(false);
      await loadVendors();
      refreshActiveEvent();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save vendor.';
      setFormError(msg);
    } finally {
      mutatingRef.current = false;
      setSaving(false);
    }
  };

  const handleInlineStatusChange = async (vendor: VendorRow, nextStatus: string) => {
    if (!activeEventId || mutatingRef.current) return;
    mutatingRef.current = true;
    setActionError(null);
    try {
      await api.updateVendor(activeEventId, vendor.id, { booking_status: nextStatus });
      showToast('Booking status updated.', 'success');
      await loadVendors();
      refreshActiveEvent();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update vendor status.';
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
      await api.deleteVendor(activeEventId, deleteTarget.id);
      setDeleteTarget(null);
      showToast('Vendor deleted.', 'success');
      await loadVendors();
      refreshActiveEvent();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete vendor.';
      setActionError(msg);
      showToast(msg, 'error');
      setDeleteTarget(null);
    } finally {
      mutatingRef.current = false;
      setDeleting(false);
    }
  };

  if (!activeEvent) {
    return (
      <div className={APP_CONTAINER_CLASS}>
        <EmptyState
          title="No active event selected"
          description="Select an existing event or create one first to compare vendors and track booking statuses."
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

  const confirmedCount = vendors.filter(
    (v) => v.booking_status === 'booked' || v.booking_status === 'confirmed'
  ).length;
  const negotiatingCount = vendors.filter(
    (v) => v.booking_status === 'negotiating' || v.booking_status === 'contacted'
  ).length;
  const totalEstimatedCost = vendors.reduce(
    (sum, v) => sum + (Number(v.estimated_cost) || 0),
    0
  );

  return (
    <div className={`${APP_CONTAINER_CLASS} space-y-6`}>
      <PageHeader
        title="Vendors"
        subtitle={`Compare categories, quotes, booking status and contacts for ${activeEvent.name}.`}
        actions={
          <Button type="button" size="sm" onClick={openAddDialog}>
            <Plus size={14} aria-hidden="true" />
            Add vendor
          </Button>
        }
      />

      {loadError && <ErrorState message={loadError} onRetry={loadVendors} />}
      {actionError && <ErrorState message={actionError} />}

      {loading && vendors.length === 0 ? (
        <LoadingState message="Loading vendor checklist..." />
      ) : (
        <>
          {/* Summary Strip */}
          <Card className="p-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 font-retro-mono">
              <div>
                <span className="text-[11px] font-bold uppercase text-[#4D433C] block">
                  Total vendors
                </span>
                <span className="text-2xl font-bold text-[#1F1A17]">{vendors.length}</span>
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase text-[#4D433C] block">
                  Confirmed / booked
                </span>
                <span className="text-2xl font-bold text-[#1F1A17]">{confirmedCount}</span>
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase text-[#4D433C] block">
                  In negotiation
                </span>
                <span className="text-2xl font-bold text-[#1F1A17]">{negotiatingCount}</span>
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase text-[#4D433C] block">
                  Estimated quotes
                </span>
                <span className="text-2xl font-bold text-[#1F1A17]">
                  {formatINR(totalEstimatedCost)}
                </span>
              </div>
            </div>
          </Card>

          {/* Comparable Vendor Table (desktop) & Stacked Rows (mobile) */}
          {vendors.length === 0 ? (
            <EmptyState
              title="No vendors added yet"
              description="Add suppliers for catering, venue, photography or sound to compare quotes and booking progress."
              action={
                <Button type="button" onClick={openAddDialog}>
                  <Plus size={14} aria-hidden="true" />
                  Add first vendor
                </Button>
              }
            />
          ) : (
            <Card className="p-5 space-y-4">
              <div className="pb-3 border-b-2 border-[#1F1A17]">
                <h2 className="font-pixel text-[22px] font-bold text-[#1F1A17] leading-none">
                  Vendor directory ({vendors.length})
                </h2>
              </div>

              {/* Mobile view */}
              <ul className="md:hidden divide-y divide-[#1F1A17]/20">
                {vendors.map((vendor) => {
                  const statusLabel =
                    BOOKING_STATUS_OPTIONS.find((opt) => opt.value === vendor.booking_status)
                      ?.label || vendor.booking_status;
                  return (
                    <li key={vendor.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <p className="font-retro-mono text-[11px] font-bold uppercase text-[#4D433C]">
                            {vendor.category}
                          </p>
                          <p className="font-retro-body text-base font-bold text-[#1F1A17] break-words">
                            {vendor.vendor_name || 'Vendor unassigned'}
                          </p>
                        </div>
                        <Badge variant={statusBadgeVariant(vendor.booking_status)} font="mono" className="shrink-0">
                          {statusLabel}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-2 font-retro-mono text-xs">
                        <div>
                          <span className="text-[10px] uppercase text-[#4D433C] block">Cost</span>
                          <span className="font-bold text-[#1F1A17]">
                            {vendor.estimated_cost ? formatINR(vendor.estimated_cost) : 'Quote pending'}
                          </span>
                          {vendor.actual_cost !== null && vendor.actual_cost !== undefined && (
                            <span className="block text-[11px] text-[#4D433C]">
                              Actual: {formatINR(vendor.actual_cost)}
                            </span>
                          )}
                        </div>
                        <div>
                          <span className="text-[10px] uppercase text-[#4D433C] block">Contact</span>
                          <span className="font-retro-body text-xs text-[#1F1A17] break-words block">
                            {vendor.contact_name || 'No contact name'}
                          </span>
                          {vendor.contact_phone && (
                            <span className="block text-[11px] text-[#4D433C]">
                              {vendor.contact_phone}
                            </span>
                          )}
                          {vendor.contact_email && (
                            <span className="block text-[11px] text-[#4D433C] break-all">
                              {vendor.contact_email}
                            </span>
                          )}
                        </div>
                      </div>

                      {vendor.notes && (
                        <p className="font-retro-body text-xs text-[#4D433C]">{vendor.notes}</p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="w-44">
                          <Select
                            aria-label={`Booking status for ${vendor.vendor_name || vendor.category}`}
                            value={vendor.booking_status}
                            onChange={(e) => handleInlineStatusChange(vendor, e.target.value)}
                            className="py-1.5 text-xs"
                          >
                            {BOOKING_STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </Select>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => openEditDialog(vendor)}
                          >
                            <Pencil size={13} aria-hidden="true" />
                            Edit
                          </Button>
                          <button
                            type="button"
                            aria-label={`Delete ${vendor.vendor_name || vendor.category}`}
                            onClick={() => setDeleteTarget(vendor)}
                            className="p-2 border-2 border-[#1F1A17] bg-[#F3E9D7] text-[#1F1A17] hover:bg-[#D93A2B] hover:text-[#FBF5E9] cursor-pointer"
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Desktop comparable table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Category &amp; Vendor</TableHead>
                      <TableHead className="text-right">Cost</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Contact</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {vendors.map((vendor) => (
                      <TableRow key={vendor.id}>
                        <TableCell>
                          <div className="space-y-0.5 max-w-xs">
                            <span className="font-retro-mono text-[11px] font-bold uppercase text-[#4D433C] block">
                              {vendor.category}
                            </span>
                            <span className="font-bold text-[#1F1A17] block">
                              {vendor.vendor_name || 'Vendor unassigned'}
                            </span>
                            {vendor.notes && (
                              <span className="text-xs text-[#4D433C] block break-words">
                                {vendor.notes}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-retro-mono whitespace-nowrap">
                          <span className="font-bold block">
                            {vendor.estimated_cost ? formatINR(vendor.estimated_cost) : 'Quote pending'}
                          </span>
                          {vendor.actual_cost !== null && vendor.actual_cost !== undefined && (
                            <span className="text-xs text-[#4D433C] block">
                              Actual: {formatINR(vendor.actual_cost)}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="min-w-44">
                          <Select
                            aria-label={`Booking status for ${vendor.vendor_name || vendor.category}`}
                            value={vendor.booking_status}
                            onChange={(e) => handleInlineStatusChange(vendor, e.target.value)}
                            className="py-1.5 text-xs"
                          >
                            {BOOKING_STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </Select>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-0.5 text-xs">
                            <span className="font-semibold text-[#1F1A17] block">
                              {vendor.contact_name || 'No contact assigned'}
                            </span>
                            {vendor.contact_phone && (
                              <span className="font-retro-mono text-[#4D433C] block">
                                {vendor.contact_phone}
                              </span>
                            )}
                            {vendor.contact_email && (
                              <span className="font-retro-mono text-[#4D433C] block break-all">
                                {vendor.contact_email}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openEditDialog(vendor)}
                            >
                              <Pencil size={13} aria-hidden="true" />
                              Edit
                            </Button>
                            <button
                              type="button"
                              aria-label={`Delete ${vendor.vendor_name || vendor.category}`}
                              onClick={() => setDeleteTarget(vendor)}
                              className="p-2 border-2 border-[#1F1A17] bg-[#F3E9D7] text-[#1F1A17] hover:bg-[#D93A2B] hover:text-[#FBF5E9] cursor-pointer"
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Card>
          )}
        </>
      )}

      {/* Dialog: Add / Edit Vendor */}
      <Dialog
        open={showFormDialog}
        onClose={() => {
          setShowFormDialog(false);
          setFormError(null);
        }}
        title={editingVendor ? 'Edit vendor' : 'Add vendor'}
        description="Track supplier service category, estimated and actual quote, contact details and booking status."
      >
        <form noValidate onSubmit={handleSaveVendor} className="space-y-4">
          {formError && <ErrorState message={formError} />}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="vendor-category"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Category / Service
              </label>
              <Input
                id="vendor-category"
                type="text"
                placeholder="Catering, Florist, Sound"
                value={category}
                disabled={saving}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setFormError(null);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="vendor-name"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Vendor / Company
              </label>
              <Input
                id="vendor-name"
                type="text"
                placeholder="Saffron Kitchen Co."
                value={vendorName}
                disabled={saving}
                onChange={(e) => setVendorName(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="vendor-est-cost"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Estimated cost (₹)
              </label>
              <Input
                id="vendor-est-cost"
                type="number"
                min="0"
                placeholder="50000"
                value={estimatedCost}
                disabled={saving}
                onChange={(e) => {
                  setEstimatedCost(e.target.value);
                  setFormError(null);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="vendor-act-cost"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Actual cost (₹)
              </label>
              <Input
                id="vendor-act-cost"
                type="number"
                min="0"
                placeholder="Optional"
                value={actualCost}
                disabled={saving}
                onChange={(e) => {
                  setActualCost(e.target.value);
                  setFormError(null);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="vendor-status"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Status
              </label>
              <Select
                id="vendor-status"
                value={bookingStatus}
                disabled={saving}
                onChange={(e) => setBookingStatus(e.target.value)}
              >
                {BOOKING_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="vendor-contact-name"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Contact person
              </label>
              <Input
                id="vendor-contact-name"
                type="text"
                placeholder="Rajesh Kumar"
                value={contactName}
                disabled={saving}
                onChange={(e) => setContactName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="vendor-contact-phone"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Phone
              </label>
              <Input
                id="vendor-contact-phone"
                type="tel"
                placeholder="+91 98765 43210"
                value={contactPhone}
                disabled={saving}
                onChange={(e) => setContactPhone(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="vendor-contact-email"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Email
              </label>
              <Input
                id="vendor-contact-email"
                type="email"
                placeholder="contact@vendor.com"
                value={contactEmail}
                disabled={saving}
                onChange={(e) => setContactEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="vendor-notes"
              className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
            >
              Notes and deliverables
            </label>
            <Textarea
              id="vendor-notes"
              rows={2}
              placeholder="Deposit schedule, load-in window, deliverables..."
              value={notes}
              disabled={saving}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t-2 border-[#1F1A17]">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => setShowFormDialog(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editingVendor ? 'Update vendor' : 'Save vendor'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Dialog: Delete Vendor Confirmation */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete vendor"
        description={`Remove "${deleteTarget?.vendor_name || deleteTarget?.category || 'this vendor'}" from the vendor directory?`}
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
            {deleting ? 'Deleting...' : 'Delete vendor'}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
