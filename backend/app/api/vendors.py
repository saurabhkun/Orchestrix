"""Vendors & Google Places Discovery API routers."""
from typing import Dict, List, Any, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.auth import get_current_user, get_user_event_or_404
from app.database import get_db
from app.models.plan import ActivityRecord
from app.models.user import User
from app.models.vendor import Vendor
from app.schemas.vendor import (
    GooglePlaceResult,
    VendorCreate,
    VendorDiscoverRequest,
    VendorDiscoverResponse,
    VendorResponse,
    VendorSearchRequest,
    VendorSearchResponse,
    VendorUpdate,
)
from app.services.places_service import (
    PlacesServiceError,
    get_place_details,
    hydrate_places_map,
    search_places,
    search_rate_limiter,
)
from app.services.vendor_discovery_service import discover_and_rank_vendors

router = APIRouter(prefix="/events/{event_id}/vendors", tags=["vendors"])
search_router = APIRouter(tags=["vendors"])


def _log(db: Session, event_id: str, action: str, details: Optional[str] = None) -> None:
    db.add(ActivityRecord(event_id=event_id, action=action, entity_type="vendor", details=details))


def _serialize_vendor(vendor: Vendor, hydrated: Optional[Dict[str, Dict[str, Any]]] = None) -> VendorResponse:
    booking_val = vendor.booking_status.value if hasattr(vendor.booking_status, "value") else str(vendor.booking_status)
    entry = (hydrated or {}).get(vendor.google_place_id or "") if vendor.google_place_id else None
    return VendorResponse(
        id=vendor.id,
        event_id=vendor.event_id,
        user_id=vendor.user_id,
        google_place_id=vendor.google_place_id,
        category=vendor.category,
        # Compliance: never return stored Google vendor_name when google_place_id is used
        vendor_name=None if vendor.google_place_id else vendor.vendor_name,
        contact_name=None if vendor.google_place_id else vendor.contact_name,
        contact_phone=None if vendor.google_place_id else vendor.contact_phone,
        contact_email=None if vendor.google_place_id else vendor.contact_email,
        estimated_cost=vendor.estimated_cost,
        actual_cost=vendor.actual_cost,
        booking_status=booking_val,
        notes=vendor.notes,
        created_at=vendor.created_at,
        place_details=entry.get("details") if entry else None,
        place_details_error=entry.get("error") if entry else None,
    )


def _perform_vendor_search(
    payload: VendorSearchRequest,
    current_user: User,
) -> VendorSearchResponse:
    try:
        data = search_places(
            query=payload.query,
            location=payload.location,
            category=payload.category,
            limit=payload.limit,
            user_key=str(current_user.id),
        )
        return VendorSearchResponse(**data)
    except PlacesServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from None


@search_router.post("/api/vendors/search", response_model=VendorSearchResponse)
def search_google_vendors(
    payload: VendorSearchRequest,
    current_user: User = Depends(get_current_user),
):
    """Search real businesses via Google Places API (New)."""
    return _perform_vendor_search(payload, current_user)


@search_router.post("/api/v1/vendors/search", response_model=VendorSearchResponse, include_in_schema=False)
def search_google_vendors_v1(
    payload: VendorSearchRequest,
    current_user: User = Depends(get_current_user),
):
    """Versioned alias for Google Places vendor search."""
    return _perform_vendor_search(payload, current_user)


def _fetch_place_details_response(place_id: str, current_user: User) -> GooglePlaceResult:
    try:
        search_rate_limiter.check_and_record(f"details:{current_user.id}")
        details = get_place_details(place_id)
        return GooglePlaceResult(**details)
    except PlacesServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from None


@search_router.get("/api/vendors/places/{place_id}", response_model=GooglePlaceResult)
def get_google_place_details(
    place_id: str,
    current_user: User = Depends(get_current_user),
):
    """Lazy-fetch Enterprise contact details (phone, website) for one selected Place ID."""
    return _fetch_place_details_response(place_id, current_user)


@search_router.get("/api/v1/vendors/places/{place_id}", response_model=GooglePlaceResult, include_in_schema=False)
def get_google_place_details_v1(
    place_id: str,
    current_user: User = Depends(get_current_user),
):
    """Versioned alias for lazy Place Details lookup."""
    return _fetch_place_details_response(place_id, current_user)


def _perform_vendor_discover(
    payload: VendorDiscoverRequest,
    current_user: User,
    db: Session,
) -> VendorDiscoverResponse:
    event = None
    if payload.event_id:
        event = get_user_event_or_404(db, payload.event_id, current_user.id)
    try:
        return discover_and_rank_vendors(
            payload,
            user_key=str(current_user.id),
            event=event,
        )
    except PlacesServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from None


@search_router.post("/api/vendors/discover", response_model=VendorDiscoverResponse)
def discover_vendors_ai(
    payload: VendorDiscoverRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """AI-powered natural-language vendor discovery and ranking over real Google Places results."""
    return _perform_vendor_discover(payload, current_user, db)


@search_router.post("/api/v1/vendors/discover", response_model=VendorDiscoverResponse, include_in_schema=False)
def discover_vendors_ai_v1(
    payload: VendorDiscoverRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Versioned alias for AI vendor discovery."""
    return _perform_vendor_discover(payload, current_user, db)


@router.get("/", response_model=List[VendorResponse])
def list_vendors(
    event_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_user_event_or_404(db, event_id, current_user.id)
    vendors = db.query(Vendor).filter(Vendor.event_id == event_id).order_by(Vendor.category, Vendor.created_at).all()
    place_ids = [v.google_place_id for v in vendors if v.google_place_id]
    hydrated = hydrate_places_map(place_ids) if place_ids else {}
    return [_serialize_vendor(v, hydrated) for v in vendors]


@router.post("/", status_code=status.HTTP_201_CREATED, response_model=VendorResponse)
def create_vendor(
    event_id: str,
    data: VendorCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_user_event_or_404(db, event_id, current_user.id)

    payload = data.model_dump()
    place_id = payload.get("google_place_id")

    if place_id:
        existing = (
            db.query(Vendor)
            .filter(Vendor.event_id == event_id, Vendor.google_place_id == place_id)
            .first()
        )
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This Google business is already added to this event.",
            )
        # Google Maps Platform policy: store Place ID only, never persist Google business details in DB
        payload["vendor_name"] = None
        payload["contact_name"] = None
        payload["contact_phone"] = None
        payload["contact_email"] = None

    vendor = Vendor(
        event_id=event_id,
        user_id=current_user.id,
        **payload,
    )
    db.add(vendor)
    _log(
        db,
        event_id,
        f"Vendor '{data.category}' added" if place_id else f"Vendor '{data.vendor_name or data.category}' added",
    )

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This Google business is already added to this event.",
        ) from None

    db.refresh(vendor)
    hydrated = hydrate_places_map([place_id]) if place_id else {}
    return _serialize_vendor(vendor, hydrated)


@router.put("/{vendor_id}", response_model=VendorResponse)
def update_vendor(
    event_id: str,
    vendor_id: str,
    data: VendorUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_user_event_or_404(db, event_id, current_user.id)
    vendor = db.query(Vendor).filter(
        Vendor.id == vendor_id,
        Vendor.event_id == event_id,
    ).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found")

    updates = data.model_dump(exclude_unset=True)
    if vendor.google_place_id:
        # Keep only user-owned editable fields on Google-linked vendor rows
        allowed_for_google = {"category", "estimated_cost", "actual_cost", "booking_status", "notes"}
        updates = {k: v for k, v in updates.items() if k in allowed_for_google}

    for field, value in updates.items():
        setattr(vendor, field, value)

    _log(db, event_id, f"Vendor '{vendor.vendor_name or vendor.category}' updated")
    db.commit()
    db.refresh(vendor)

    hydrated = hydrate_places_map([vendor.google_place_id]) if vendor.google_place_id else {}
    return _serialize_vendor(vendor, hydrated)


@router.delete("/{vendor_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_vendor(
    event_id: str,
    vendor_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_user_event_or_404(db, event_id, current_user.id)
    vendor = db.query(Vendor).filter(
        Vendor.id == vendor_id,
        Vendor.event_id == event_id,
    ).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found")
    db.delete(vendor)
    _log(db, event_id, f"Vendor '{vendor.vendor_name or vendor.category}' deleted")
    db.commit()
