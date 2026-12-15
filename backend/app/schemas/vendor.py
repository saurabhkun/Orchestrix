"""Pydantic schemas for vendors and Google Places discovery."""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


class BookingStatus(str, Enum):
    not_contacted = "not_contacted"
    contacted = "contacted"
    negotiating = "negotiating"
    booked = "booked"
    confirmed = "confirmed"
    cancelled = "cancelled"


class VendorSearchRequest(BaseModel):
    query: str = Field(default="", max_length=200)
    location: Optional[str] = Field(default=None, max_length=200)
    category: Optional[str] = Field(default=None, max_length=120)
    limit: int = Field(default=10, ge=1, le=20)

    @field_validator("query", "location", "category", mode="before")
    @classmethod
    def strip_text(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return str(v).strip()


class CoordinatesOut(BaseModel):
    latitude: float
    longitude: float


class GooglePlaceResult(BaseModel):
    place_id: str
    business_name: str
    address: Optional[str] = None
    category: Optional[str] = None
    coordinates: Optional[CoordinatesOut] = None
    google_maps_uri: Optional[str] = None
    national_phone: Optional[str] = None
    international_phone: Optional[str] = None
    website_uri: Optional[str] = None
    price_level: Optional[str] = None
    photo_name: Optional[str] = None
    rating: Optional[float] = None
    review_count: Optional[int] = None


class VendorRequirements(BaseModel):
    category: Optional[str] = Field(default=None, max_length=120)
    location: Optional[str] = Field(default=None, max_length=200)
    budget_inr: Optional[float] = Field(default=None, ge=0)
    guest_count: Optional[int] = Field(default=None, ge=1)
    style_preferences: Optional[str] = Field(default=None, max_length=300)
    required_services: List[str] = Field(default_factory=list)
    limit: int = Field(default=5, ge=1, le=15)
    require_website: bool = False
    affordable_only: bool = False


class VendorDiscoverTurn(BaseModel):
    role: str = Field(..., pattern="^(user|assistant)$")
    content: str = Field(..., min_length=1, max_length=1000)


class VendorDiscoverRequest(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=1000)
    history: List[VendorDiscoverTurn] = Field(default_factory=list)
    current_requirements: Optional[VendorRequirements] = None
    event_id: Optional[str] = None


class RankedVendorRecommendation(BaseModel):
    place: GooglePlaceResult
    ai_relevance_score: int = Field(..., ge=0, le=100)
    match_reasons: List[str] = Field(default_factory=list)
    verified_facts: List[str] = Field(default_factory=list)
    caution_note: str = (
        "Live pricing and availability are not provided by Google Places — confirm directly by enquiry."
    )


class VendorDiscoverResponse(BaseModel):
    extracted_requirements: VendorRequirements
    needs_clarification: bool = False
    follow_up_question: Optional[str] = None
    search_query_used: Optional[str] = None
    recommendations: List[RankedVendorRecommendation] = Field(default_factory=list)
    used_ai: bool = False
    fallback_reason: Optional[str] = None
    attribution_notice: str = (
        "Business listings sourced live from Google Places. Relevance scores and match explanations are AI-generated."
    )


class VendorSearchResponse(BaseModel):
    query: str
    total: int
    results: List[GooglePlaceResult]


def _clean_place_id(raw: Optional[str]) -> Optional[str]:
    if raw is None:
        return None
    cleaned = str(raw).strip()
    if cleaned.startswith("places/"):
        cleaned = cleaned[len("places/"):].strip()
    return cleaned or None


class VendorCreate(BaseModel):
    category: str = Field(..., min_length=1, max_length=255)
    google_place_id: Optional[str] = Field(default=None, max_length=255)
    vendor_name: Optional[str] = Field(default=None, max_length=255)
    contact_name: Optional[str] = Field(default=None, max_length=255)
    contact_phone: Optional[str] = Field(default=None, max_length=50)
    contact_email: Optional[str] = Field(default=None, max_length=255)
    estimated_cost: Optional[float] = Field(default=None, ge=0)
    actual_cost: Optional[float] = Field(default=None, ge=0)
    booking_status: BookingStatus = BookingStatus.not_contacted
    notes: Optional[str] = None

    @field_validator("category")
    @classmethod
    def category_not_blank(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Category cannot be empty")
        return clean

    @field_validator("google_place_id", mode="before")
    @classmethod
    def normalize_place_id(cls, v: Optional[str]) -> Optional[str]:
        return _clean_place_id(v)


class VendorUpdate(BaseModel):
    category: Optional[str] = Field(default=None, min_length=1, max_length=255)
    vendor_name: Optional[str] = Field(default=None, max_length=255)
    contact_name: Optional[str] = Field(default=None, max_length=255)
    contact_phone: Optional[str] = Field(default=None, max_length=50)
    contact_email: Optional[str] = Field(default=None, max_length=255)
    estimated_cost: Optional[float] = Field(default=None, ge=0)
    actual_cost: Optional[float] = Field(default=None, ge=0)
    booking_status: Optional[BookingStatus] = None
    notes: Optional[str] = None


class VendorResponse(BaseModel):
    id: str
    event_id: str
    user_id: Optional[str] = None
    google_place_id: Optional[str] = None
    category: str
    vendor_name: Optional[str] = None
    contact_name: Optional[str] = None
    contact_phone: Optional[str] = None
    contact_email: Optional[str] = None
    estimated_cost: Optional[float] = None
    actual_cost: Optional[float] = None
    booking_status: str
    notes: Optional[str] = None
    created_at: Optional[datetime] = None
    place_details: Optional[GooglePlaceResult] = None
    place_details_error: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)
