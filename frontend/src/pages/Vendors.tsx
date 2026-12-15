import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink, Globe, MapPin, Pencil, Phone, Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import api from '../api/client';
import type { GooglePlaceResult, VendorItem } from '../api/types';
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
import AIVendorDiscovery from '../components/vendors/AIVendorDiscovery';

type VendorRow = VendorItem;

const DISCOVERY_CATEGORY_OPTIONS = [
  { value: '', label: 'All categories' },
  { value: 'Catering', label: 'Catering' },
  { value: 'Venue', label: 'Venue' },
  { value: 'Photography', label: 'Photography' },
  { value: 'Florist', label: 'Florist' },
  { value: 'Sound & AV', label: 'Sound & AV' },
  { value: 'Decor', label: 'Decor' },
  { value: 'Entertainment', label: 'Entertainment' },
  { value: 'Transport', label: 'Transport' },
];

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

function getVendorDisplayName(vendor: VendorRow): string {
  if (vendor.google_place_id) {
    return vendor.place_details?.business_name || 'Google business unavailable';
  }
  return vendor.vendor_name || 'Vendor unassigned';
}

function toSafeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function toTelHref(phone?: string | null): string | null {
  if (!phone) return null;
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : null;
}

export default function Vendors() {
  const { activeEvent, activeEventId, events, setActiveEventId, refreshActiveEvent } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [vendors, setVendors] = useState<VendorRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Google Maps Vendor Discovery state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCategory, setSearchCategory] = useState('');
  const [searchLocation, setSearchLocation] = useState('');
  const [locationEdited, setLocationEdited] = useState(false);
  const [targetEventId, setTargetEventId] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [lastSearchedLabel, setLastSearchedLabel] = useState('');
  const [searchResults, setSearchResults] = useState<GooglePlaceResult[]>([]);
  const [targetEventPlaceIds, setTargetEventPlaceIds] = useState<Set<string>>(new Set());
  const [placeDetailsById, setPlaceDetailsById] = useState<Record<string, GooglePlaceResult>>({});
  const [loadingPlaceIds, setLoadingPlaceIds] = useState<Record<string, boolean>>({});
  const [placeDetailsErrorById, setPlaceDetailsErrorById] = useState<Record<string, string>>({});

  // Assign discovered Google business dialog state
  const [assignPlace, setAssignPlace] = useState<GooglePlaceResult | null>(null);
  const [assignEventId, setAssignEventId] = useState('');
  const [assignCategory, setAssignCategory] = useState('');
  const [assignCost, setAssignCost] = useState('');
  const [assignStatus, setAssignStatus] = useState('not_contacted');
  const [assignNotes, setAssignNotes] = useState('');
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);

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
  const searchingRef = useRef(false);

  useEffect(() => {
    if (activeEventId && !targetEventId) {
      setTargetEventId(activeEventId);
    }
  }, [activeEventId, targetEventId]);

  const selectedSearchEvent = useMemo(
    () => events.find((ev) => ev.id === (targetEventId || activeEventId)) || activeEvent,
    [events, targetEventId, activeEventId, activeEvent]
  );

  useEffect(() => {
    if (!locationEdited) {
      setSearchLocation(selectedSearchEvent?.location || '');
    }
  }, [selectedSearchEvent?.location, locationEdited]);

  useEffect(() => {
    const resolvedId = targetEventId || activeEventId;
    if (!resolvedId || resolvedId === activeEventId) {
      const next = new Set<string>();
      vendors.forEach((v) => {
        if (v.google_place_id) next.add(v.google_place_id);
      });
      setTargetEventPlaceIds(next);
      return;
    }

    let cancelled = false;
    api
      .listVendors(resolvedId)
      .then((rows) => {
        if (cancelled) return;
        const next = new Set<string>();
        (Array.isArray(rows) ? rows : []).forEach((v) => {
          if (v.google_place_id) next.add(v.google_place_id);
        });
        setTargetEventPlaceIds(next);
      })
      .catch(() => {
        if (!cancelled) setTargetEventPlaceIds(new Set());
      });
    return () => {
      cancelled = true;
    };
  }, [targetEventId, activeEventId, vendors]);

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
      const isGoogleVendor = Boolean(editingVendor?.google_place_id);
      const payload: Record<string, unknown> = isGoogleVendor
        ? {
            category: category.trim(),
            estimated_cost: est,
            actual_cost: act,
            booking_status: bookingStatus,
            notes: notes.trim() || undefined,
          }
        : {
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

  const runGoogleSearch = async () => {
    if (searchingRef.current) return;
    const trimmedQuery = searchQuery.trim();
    const trimmedLocation = searchLocation.trim();
    if (!trimmedQuery && !searchCategory) {
      setSearchError('Enter a search term or pick a vendor category.');
      return;
    }

    searchingRef.current = true;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await api.searchGoogleVendors({
        query: trimmedQuery || `${searchCategory} vendors`,
        location: trimmedLocation || undefined,
        category: searchCategory || undefined,
        limit: 10,
      });
      setHasSearched(true);
      setLastSearchedLabel(res.query);
      setSearchResults(Array.isArray(res.results) ? res.results : []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Vendor search failed.';
      setSearchError(msg);
    } finally {
      searchingRef.current = false;
      setSearching(false);
    }
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runGoogleSearch();
  };

  const loadPlaceContactDetails = async (placeId: string) => {
    if (placeDetailsById[placeId] || loadingPlaceIds[placeId]) return;
    setLoadingPlaceIds((prev) => ({ ...prev, [placeId]: true }));
    setPlaceDetailsErrorById((prev) => {
      if (!prev[placeId]) return prev;
      const next = { ...prev };
      delete next[placeId];
      return next;
    });
    try {
      const details = await api.getPlaceDetails(placeId);
      setPlaceDetailsById((prev) => ({ ...prev, [placeId]: details }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not load contact details.';
      setPlaceDetailsErrorById((prev) => ({ ...prev, [placeId]: msg }));
    } finally {
      setLoadingPlaceIds((prev) => {
        const next = { ...prev };
        delete next[placeId];
        return next;
      });
    }
  };

  const openAssignDialog = (place: GooglePlaceResult) => {
    const resolvedEventId = targetEventId || activeEventId || events[0]?.id || '';
    const hydratedPlace = placeDetailsById[place.place_id] || place;
    setAssignPlace(hydratedPlace);
    setAssignEventId(resolvedEventId);
    setAssignCategory(searchCategory || place.category || 'Vendor');
    setAssignCost('');
    setAssignStatus('not_contacted');
    setAssignNotes('');
    setAssignError(null);
    if (!placeDetailsById[place.place_id]) {
      loadPlaceContactDetails(place.place_id);
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignPlace || !assignEventId || mutatingRef.current) return;
    if (!assignCategory.trim()) {
      setAssignError('Enter a service category.');
      return;
    }

    const est = assignCost === '' ? undefined : Number(assignCost);
    if (est !== undefined && (!Number.isFinite(est) || est < 0)) {
      setAssignError('Quoted price must be zero or greater.');
      return;
    }

    setAssignError(null);
    mutatingRef.current = true;
    setAssigning(true);
    try {
      await api.createVendor(assignEventId, {
        google_place_id: assignPlace.place_id,
        category: assignCategory.trim(),
        estimated_cost: est,
        booking_status: assignStatus,
        notes: assignNotes.trim() || undefined,
      });
      setTargetEventPlaceIds((prev) => new Set(prev).add(assignPlace.place_id));
      setAssignPlace(null);
      showToast(`Added ${assignPlace.business_name} to event.`, 'success');

      if (assignEventId !== activeEventId) {
        setActiveEventId(assignEventId);
      } else {
        await loadVendors();
      }
      refreshActiveEvent();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to link vendor to event.';
      setAssignError(msg);
    } finally {
      mutatingRef.current = false;
      setAssigning(false);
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

          {/* AI-Powered Vendor Discovery & Ranking */}
          <AIVendorDiscovery
            eventId={targetEventId || activeEventId || null}
            savedPlaceIds={targetEventPlaceIds}
            placeDetailsById={placeDetailsById}
            loadingPlaceIds={loadingPlaceIds}
            onLoadContactDetails={loadPlaceContactDetails}
            onShortlistPlace={openAssignDialog}
          />

          {/* Google Maps Vendor Discovery */}
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
              <div>
                <h2 className="font-pixel text-[22px] font-bold text-[#1F1A17] leading-none">
                  Find real vendors on Google Maps
                </h2>
                <p className="font-retro-body text-xs text-[#4D433C] mt-1">
                  Search live businesses near your event location and attach selected places to an event.
                </p>
              </div>
              <span className="font-retro-mono text-[11px] font-bold uppercase text-[#4D433C]">
                Powered by Google
              </span>
            </div>

            <form noValidate onSubmit={handleSearchSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4 space-y-1">
                <label
                  htmlFor="vendor-search-query"
                  className="block font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17]"
                >
                  Search query
                </label>
                <Input
                  id="vendor-search-query"
                  type="text"
                  placeholder="Wedding photographers, banquet hall, caterers..."
                  value={searchQuery}
                  disabled={searching}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchError(null);
                  }}
                />
              </div>

              <div className="md:col-span-2 space-y-1">
                <label
                  htmlFor="vendor-search-category"
                  className="block font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17]"
                >
                  Category
                </label>
                <Select
                  id="vendor-search-category"
                  value={searchCategory}
                  disabled={searching}
                  onChange={(e) => {
                    setSearchCategory(e.target.value);
                    setSearchError(null);
                  }}
                >
                  {DISCOVERY_CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value || 'all'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="md:col-span-2 space-y-1">
                <label
                  htmlFor="vendor-search-event"
                  className="block font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17]"
                >
                  Target event
                </label>
                <Select
                  id="vendor-search-event"
                  value={targetEventId || activeEventId || ''}
                  disabled={searching || events.length === 0}
                  onChange={(e) => {
                    setTargetEventId(e.target.value);
                    setLocationEdited(false);
                  }}
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="md:col-span-2 space-y-1">
                <label
                  htmlFor="vendor-search-location"
                  className="block font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17]"
                >
                  Location
                </label>
                <Input
                  id="vendor-search-location"
                  type="text"
                  placeholder="City or venue area"
                  value={searchLocation}
                  disabled={searching}
                  onChange={(e) => {
                    setSearchLocation(e.target.value);
                    setLocationEdited(true);
                  }}
                />
              </div>

              <div className="md:col-span-2">
                <Button type="submit" disabled={searching} className="w-full justify-center">
                  <Search size={14} aria-hidden="true" />
                  {searching ? 'Searching...' : 'Search'}
                </Button>
              </div>
            </form>

            {searchError && <ErrorState message={searchError} onRetry={runGoogleSearch} />}

            {searching ? (
              <LoadingState message="Searching Google Places..." />
            ) : hasSearched && searchResults.length === 0 ? (
              <EmptyState
                title="No matching businesses found"
                description="Try another service keyword, switch category, or broaden the location."
              />
            ) : searchResults.length > 0 ? (
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2 font-retro-mono text-[11px] uppercase text-[#4D433C]">
                  <span>
                    {searchResults.length} results for &quot;{lastSearchedLabel}&quot;
                  </span>
                  <span>Select a business to store its Place ID on your event</span>
                </div>

                <ul className="divide-y-2 divide-[#1F1A17]/20 border-2 border-[#1F1A17] bg-[#F3E9D7]">
                  {searchResults.map((place) => {
                    const alreadyAdded = targetEventPlaceIds.has(place.place_id);
                    const loadedDetails = placeDetailsById[place.place_id];
                    const mergedPlace = loadedDetails ? { ...place, ...loadedDetails } : place;
                    const displayPhone = mergedPlace.national_phone || mergedPlace.international_phone || null;
                    const telHref = toTelHref(mergedPlace.international_phone || mergedPlace.national_phone);
                    const websiteHref = toSafeHttpUrl(mergedPlace.website_uri);
                    const mapsHref = toSafeHttpUrl(mergedPlace.google_maps_uri);
                    const isLoadingDetails = Boolean(loadingPlaceIds[place.place_id]);
                    const detailsError = placeDetailsErrorById[place.place_id];
                    return (
                      <li
                        key={place.place_id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-retro-body text-base font-bold text-[#1F1A17] break-words">
                              {mergedPlace.business_name}
                            </span>
                            {mergedPlace.category && (
                              <Badge variant="outline" font="mono">
                                {mergedPlace.category}
                              </Badge>
                            )}
                            {mergedPlace.rating !== null && mergedPlace.rating !== undefined && (
                              <span className="font-retro-mono text-xs text-[#1F1A17]">
                                {mergedPlace.rating.toFixed(1)}
                                {mergedPlace.review_count !== null && mergedPlace.review_count !== undefined
                                  ? ` (${mergedPlace.review_count})`
                                  : ''}
                              </span>
                            )}
                          </div>

                          <p className="font-retro-body text-xs text-[#4D433C] flex items-start gap-1.5">
                            <MapPin size={13} className="shrink-0 mt-0.5 text-[#1F1A17]" aria-hidden="true" />
                            <span>{mergedPlace.address || 'Address unavailable'}</span>
                          </p>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-retro-mono text-[11px] text-[#4D433C]">
                            {mergedPlace.coordinates && (
                              <span>
                                {mergedPlace.coordinates.latitude.toFixed(4)}, {mergedPlace.coordinates.longitude.toFixed(4)}
                              </span>
                            )}
                            {mapsHref && (
                              <a
                                href={mapsHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]"
                              >
                                Open in Google Maps
                                <ExternalLink size={11} aria-hidden="true" />
                              </a>
                            )}
                            {websiteHref && (
                              <a
                                href={websiteHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]"
                              >
                                <Globe size={11} aria-hidden="true" />
                                Website
                              </a>
                            )}
                          </div>

                          {loadedDetails ? (
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-retro-mono text-xs pt-0.5">
                              {telHref && displayPhone ? (
                                <a
                                  href={telHref}
                                  className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]"
                                >
                                  <Phone size={12} aria-hidden="true" />
                                  {displayPhone}
                                </a>
                              ) : (
                                <span className="text-[#4D433C]">Phone number unavailable</span>
                              )}
                            </div>
                          ) : (
                            <div className="pt-0.5 flex flex-wrap items-center gap-3">
                              <button
                                type="button"
                                disabled={isLoadingDetails}
                                onClick={() => loadPlaceContactDetails(place.place_id)}
                                className="font-retro-mono text-[11px] font-bold text-[#1F1A17] underline hover:text-[#FF6B35] cursor-pointer disabled:opacity-50"
                              >
                                {isLoadingDetails ? 'Loading contact details...' : 'View contact details'}
                              </button>
                              {detailsError && (
                                <span className="font-retro-mono text-[11px] text-[#D93A2B]">
                                  {detailsError}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="shrink-0 flex items-center gap-2">
                          {alreadyAdded ? (
                            <Button type="button" variant="outline" size="sm" disabled>
                              Added
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => openAssignDialog(mergedPlace)}
                            >
                              <Plus size={13} aria-hidden="true" />
                              Add to event
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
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
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-retro-mono text-[11px] font-bold uppercase text-[#4D433C]">
                              {vendor.category}
                            </p>
                            {vendor.google_place_id && (
                              <Badge variant="outline" font="mono">
                                Google
                              </Badge>
                            )}
                          </div>
                          <p className="font-retro-body text-base font-bold text-[#1F1A17] break-words">
                            {getVendorDisplayName(vendor)}
                          </p>
                          {vendor.place_details?.address && (
                            <p className="font-retro-body text-xs text-[#4D433C] break-words">
                              {vendor.place_details.address}
                            </p>
                          )}
                          {vendor.place_details_error && (
                            <p className="font-retro-body text-xs font-medium text-[#B42318]">
                              {vendor.place_details_error}
                            </p>
                          )}
                        </div>
                        <Badge variant={statusBadgeVariant(vendor.booking_status)} font="mono" className="shrink-0">
                          {statusLabel}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-2 font-retro-body text-[13px] tabular-nums">
                        <div>
                          <span className="text-xs font-medium text-[#4D433C] block">Cost</span>
                          <span className="font-stat-value font-bold text-[#1F1A17]">
                            {vendor.estimated_cost ? formatINR(vendor.estimated_cost) : 'Quote pending'}
                          </span>
                          {vendor.actual_cost !== null && vendor.actual_cost !== undefined && (
                            <span className="block font-stat-value text-xs text-[#4D433C]">
                              Actual: {formatINR(vendor.actual_cost)}
                            </span>
                          )}
                        </div>
                        <div>
                          <span className="text-xs font-medium text-[#4D433C] block">
                            Contact &amp; Links
                          </span>
                          {vendor.google_place_id ? (
                            <div className="space-y-0.5">
                              {(() => {
                                const phone =
                                  vendor.place_details?.national_phone ||
                                  vendor.place_details?.international_phone;
                                const tel = toTelHref(
                                  vendor.place_details?.international_phone ||
                                    vendor.place_details?.national_phone
                                );
                                if (tel && phone) {
                                  return (
                                    <a
                                      href={tel}
                                      className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]"
                                    >
                                      <Phone size={11} aria-hidden="true" />
                                      {phone}
                                    </a>
                                  );
                                }
                                return (
                                  <span className="font-retro-body text-xs text-[#4D433C] block">
                                    {vendor.place_details ? 'Phone number unavailable' : 'Phone unavailable'}
                                  </span>
                                );
                              })()}
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                {toSafeHttpUrl(vendor.place_details?.google_maps_uri) && (
                                  <a
                                    href={toSafeHttpUrl(vendor.place_details?.google_maps_uri)!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]"
                                  >
                                    Google Maps
                                    <ExternalLink size={11} aria-hidden="true" />
                                  </a>
                                )}
                                {toSafeHttpUrl(vendor.place_details?.website_uri) && (
                                  <a
                                    href={toSafeHttpUrl(vendor.place_details?.website_uri)!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]"
                                  >
                                    <Globe size={11} aria-hidden="true" />
                                    Website
                                  </a>
                                )}
                              </div>
                            </div>
                          ) : (
                            <>
                              <span className="font-retro-body text-xs text-[#1F1A17] break-words block">
                                {vendor.contact_name || 'No contact name'}
                              </span>
                              {toTelHref(vendor.contact_phone) ? (
                                <a
                                  href={toTelHref(vendor.contact_phone)!}
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1F1A17] underline hover:text-[#FF6B35]"
                                >
                                  <Phone size={10} aria-hidden="true" />
                                  {vendor.contact_phone}
                                </a>
                              ) : (
                                <span className="block text-[11px] text-[#4D433C]">
                                  Phone number unavailable
                                </span>
                              )}
                              {vendor.contact_email && (
                                <span className="block text-[11px] text-[#4D433C] break-all">
                                  {vendor.contact_email}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {vendor.notes && (
                        <p className="font-retro-body text-xs text-[#4D433C]">{vendor.notes}</p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="w-44">
                          <Select
                            aria-label={`Booking status for ${getVendorDisplayName(vendor)}`}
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
                            aria-label={`Delete ${getVendorDisplayName(vendor)}`}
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
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-retro-mono text-xs font-bold uppercase text-[#4D433C]">
                                {vendor.category}
                              </span>
                              {vendor.google_place_id && (
                                <Badge variant="outline" font="mono">
                                  Google
                                </Badge>
                              )}
                            </div>
                            <span className="font-bold text-[#1F1A17] block">
                              {getVendorDisplayName(vendor)}
                            </span>
                            {vendor.place_details?.address && (
                              <span className="text-xs text-[#4D433C] block break-words">
                                {vendor.place_details.address}
                              </span>
                            )}
                            {vendor.place_details_error && (
                              <span className="font-retro-body text-xs font-medium text-[#B42318] block">
                                {vendor.place_details_error}
                              </span>
                            )}
                            {vendor.notes && (
                              <span className="text-xs text-[#4D433C] block break-words">
                                {vendor.notes}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-stat-value whitespace-nowrap">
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
                            aria-label={`Booking status for ${getVendorDisplayName(vendor)}`}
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
                            {vendor.google_place_id ? (
                              <>
                                {(() => {
                                  const phone =
                                    vendor.place_details?.national_phone ||
                                    vendor.place_details?.international_phone;
                                  const tel = toTelHref(
                                    vendor.place_details?.international_phone ||
                                      vendor.place_details?.national_phone
                                  );
                                  if (tel && phone) {
                                    return (
                                      <a
                                        href={tel}
                                        className="inline-flex items-center gap-1 font-retro-mono font-bold text-[#1F1A17] underline hover:text-[#FF6B35] block"
                                      >
                                        <Phone size={11} aria-hidden="true" />
                                        {phone}
                                      </a>
                                    );
                                  }
                                  return (
                                    <span className="font-retro-mono text-[11px] text-[#4D433C] block">
                                      Phone number unavailable
                                    </span>
                                  );
                                })()}
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                  {toSafeHttpUrl(vendor.place_details?.google_maps_uri) ? (
                                    <a
                                      href={toSafeHttpUrl(vendor.place_details?.google_maps_uri)!}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]"
                                    >
                                      Open in Google Maps
                                      <ExternalLink size={11} aria-hidden="true" />
                                    </a>
                                  ) : (
                                    <span className="font-retro-mono text-[#4D433C]">
                                      Place ID: {vendor.google_place_id}
                                    </span>
                                  )}
                                  {toSafeHttpUrl(vendor.place_details?.website_uri) && (
                                    <a
                                      href={toSafeHttpUrl(vendor.place_details?.website_uri)!}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]"
                                    >
                                      <Globe size={11} aria-hidden="true" />
                                      Website
                                    </a>
                                  )}
                                </div>
                              </>
                            ) : (
                              <>
                                <span className="font-semibold text-[#1F1A17] block">
                                  {vendor.contact_name || 'No contact assigned'}
                                </span>
                                {toTelHref(vendor.contact_phone) ? (
                                  <a
                                    href={toTelHref(vendor.contact_phone)!}
                                    className="inline-flex items-center gap-1 font-retro-mono font-bold text-[#1F1A17] underline hover:text-[#FF6B35]"
                                  >
                                    <Phone size={11} aria-hidden="true" />
                                    {vendor.contact_phone}
                                  </a>
                                ) : (
                                  <span className="font-retro-mono text-[11px] text-[#4D433C] block">
                                    Phone number unavailable
                                  </span>
                                )}
                                {vendor.contact_email && (
                                  <span className="font-retro-mono text-[#4D433C] block break-all">
                                    {vendor.contact_email}
                                  </span>
                                )}
                              </>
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
                              aria-label={`Delete ${getVendorDisplayName(vendor)}`}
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
        description={
          editingVendor?.google_place_id
            ? 'Update category, quote amounts, booking status and event notes. Business details stay synced live from Google Places.'
            : 'Track supplier service category, estimated and actual quote, contact details and booking status.'
        }
      >
        <form noValidate onSubmit={handleSaveVendor} className="space-y-4">
          {formError && <ErrorState message={formError} />}

          {editingVendor?.google_place_id && (
            <div className="p-3 border-2 border-[#1F1A17] bg-[#F3E9D7] space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-retro-body text-sm font-bold text-[#1F1A17]">
                  {getVendorDisplayName(editingVendor)}
                </span>
                <Badge variant="outline" font="mono">
                  Google Place
                </Badge>
              </div>
              {editingVendor.place_details?.address && (
                <p className="font-retro-body text-xs text-[#4D433C]">
                  {editingVendor.place_details.address}
                </p>
              )}
            </div>
          )}

          <div className={`grid grid-cols-1 ${editingVendor?.google_place_id ? '' : 'sm:grid-cols-2'} gap-3`}>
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

            {!editingVendor?.google_place_id && (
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
            )}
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

          {!editingVendor?.google_place_id && (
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
          )}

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

      {/* Dialog: Assign Google Business to Event */}
      <Dialog
        open={Boolean(assignPlace)}
        onClose={() => {
          setAssignPlace(null);
          setAssignError(null);
        }}
        title="Add Google business to event"
        description="Save this venue or supplier to your event using its Google Place ID."
      >
        {assignPlace && (
          <form noValidate onSubmit={handleAssignSubmit} className="space-y-4">
            {assignError && <ErrorState message={assignError} />}

            {(() => {
              const livePlace = placeDetailsById[assignPlace.place_id] || assignPlace;
              const livePhone = livePlace.national_phone || livePlace.international_phone;
              const liveTel = toTelHref(livePlace.international_phone || livePlace.national_phone);
              const liveWeb = toSafeHttpUrl(livePlace.website_uri);
              return (
                <div className="p-3 border-2 border-[#1F1A17] bg-[#F3E9D7] space-y-1">
                  <span className="font-retro-body text-sm font-bold text-[#1F1A17] block">
                    {livePlace.business_name}
                  </span>
                  {livePlace.address && (
                    <span className="font-retro-body text-xs text-[#4D433C] block">
                      {livePlace.address}
                    </span>
                  )}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-retro-mono text-[11px]">
                    {loadingPlaceIds[assignPlace.place_id] ? (
                      <span className="text-[#4D433C]">Loading contact details...</span>
                    ) : liveTel && livePhone ? (
                      <a
                        href={liveTel}
                        className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]"
                      >
                        <Phone size={11} aria-hidden="true" />
                        {livePhone}
                      </a>
                    ) : (
                      <span className="text-[#4D433C]">Phone number unavailable</span>
                    )}
                    {liveWeb && (
                      <a
                        href={liveWeb}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-[#1F1A17] underline hover:text-[#FF6B35]"
                      >
                        <Globe size={11} aria-hidden="true" />
                        Website
                      </a>
                    )}
                  </div>
                  <span className="font-retro-mono text-[11px] text-[#4D433C] block">
                    Place ID: {livePlace.place_id}
                  </span>
                </div>
              );
            })()}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="assign-event"
                  className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                >
                  Event
                </label>
                <Select
                  id="assign-event"
                  value={assignEventId}
                  disabled={assigning}
                  onChange={(e) => setAssignEventId(e.target.value)}
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="assign-category"
                  className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                >
                  Category / Service
                </label>
                <Input
                  id="assign-category"
                  type="text"
                  value={assignCategory}
                  disabled={assigning}
                  onChange={(e) => {
                    setAssignCategory(e.target.value);
                    setAssignError(null);
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="assign-cost"
                  className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                >
                  Quoted price (₹)
                </label>
                <Input
                  id="assign-cost"
                  type="number"
                  min="0"
                  placeholder="Optional"
                  value={assignCost}
                  disabled={assigning}
                  onChange={(e) => {
                    setAssignCost(e.target.value);
                    setAssignError(null);
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="assign-status"
                  className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
                >
                  Booking status
                </label>
                <Select
                  id="assign-status"
                  value={assignStatus}
                  disabled={assigning}
                  onChange={(e) => setAssignStatus(e.target.value)}
                >
                  {BOOKING_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="assign-notes"
                className="block font-retro-mono text-xs font-bold uppercase text-[#1F1A17]"
              >
                Notes
              </label>
              <Textarea
                id="assign-notes"
                rows={2}
                placeholder="Quote validity, contact notes, site visit timing..."
                value={assignNotes}
                disabled={assigning}
                onChange={(e) => setAssignNotes(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t-2 border-[#1F1A17]">
              <Button
                type="button"
                variant="outline"
                disabled={assigning}
                onClick={() => setAssignPlace(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={assigning}>
                {assigning ? 'Adding...' : 'Save to event'}
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* Dialog: Delete Vendor Confirmation */}
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete vendor"
        description={`Remove "${deleteTarget ? getVendorDisplayName(deleteTarget) : 'this vendor'}" from the vendor directory?`}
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
