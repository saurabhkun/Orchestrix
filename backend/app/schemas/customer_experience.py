"""Pydantic schemas for Customer Experience (Gallery, Before/After, Reviews, Stories, Support, Moderation)."""
from __future__ import annotations

from datetime import datetime
from enum import Enum
import re
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

_SAFE_DATA_IMAGE_RE = re.compile(r"^data:image/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$")
_SAFE_HTTP_IMAGE_RE = re.compile(r"^https?://[^\s<>\"']+$", re.IGNORECASE)


def _validate_safe_image(raw: Optional[str]) -> Optional[str]:
    if raw is None:
        return None
    clean = raw.strip()
    if not clean:
        return None
    if len(clean) > 2_000_000:
        raise ValueError("Uploaded image exceeds 1.5 MB encoded limit.")
    if _SAFE_DATA_IMAGE_RE.match(clean):
        return clean
    if _SAFE_HTTP_IMAGE_RE.match(clean) and len(clean) <= 500:
        return clean
    raise ValueError("Image must be an https:// URL or a base64 PNG/JPEG/WEBP data URL (SVG/HTML blocked).")


class GalleryCreate(BaseModel):
    event_id: Optional[str] = None
    title: str = Field(..., min_length=2, max_length=255)
    event_type: str = Field(default="wedding", max_length=64)
    decor_style: Optional[str] = Field(default=None, max_length=120)
    description: str = Field(..., min_length=5, max_length=2000)
    image_url: Optional[str] = None
    before_image_url: Optional[str] = None
    after_image_url: Optional[str] = None
    is_before_after: bool = False

    @field_validator("image_url", "before_image_url", "after_image_url")
    @classmethod
    def check_image(cls, v: Optional[str]) -> Optional[str]:
        return _validate_safe_image(v)


class GalleryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    author_name: Optional[str] = None
    event_id: Optional[str] = None
    title: str
    event_type: str
    decor_style: Optional[str] = None
    description: str
    image_url: Optional[str] = None
    before_image_url: Optional[str] = None
    after_image_url: Optional[str] = None
    is_before_after: bool
    moderation_status: str
    created_at: Optional[datetime] = None


class ReviewTargetType(str, Enum):
    platform = "platform"
    vendor = "vendor"


class ReviewCreate(BaseModel):
    event_id: Optional[str] = None
    vendor_id: Optional[str] = None
    target_type: ReviewTargetType = ReviewTargetType.platform
    vendor_name: Optional[str] = Field(default=None, max_length=255)
    rating: int = Field(..., ge=1, le=5)
    title: str = Field(..., min_length=2, max_length=255)
    comment: str = Field(..., min_length=5, max_length=2000)
    is_testimonial: bool = False


class ReviewReportRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=500)


class ReviewResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    author_name: Optional[str] = None
    event_id: Optional[str] = None
    vendor_id: Optional[str] = None
    target_type: str
    vendor_name: Optional[str] = None
    rating: int
    title: str
    comment: str
    is_testimonial: bool
    is_verified_customer: bool
    moderation_status: str
    report_count: int
    report_reason: Optional[str] = None
    created_at: Optional[datetime] = None


class SuccessStoryCreate(BaseModel):
    event_id: Optional[str] = None
    title: str = Field(..., min_length=2, max_length=255)
    event_type: str = Field(default="wedding", max_length=64)
    budget_range: str = Field(..., min_length=2, max_length=120)
    services_used: str = Field(..., min_length=3, max_length=600)
    challenges: str = Field(..., min_length=5, max_length=1500)
    solutions: str = Field(..., min_length=5, max_length=1500)
    outcome: str = Field(..., min_length=5, max_length=1500)


class SuccessStoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    author_name: Optional[str] = None
    event_id: Optional[str] = None
    title: str
    event_type: str
    budget_range: str
    services_used: str
    challenges: str
    solutions: str
    outcome: str
    moderation_status: str
    created_at: Optional[datetime] = None


class SupportType(str, Enum):
    support = "support"
    complaint = "complaint"
    suggestion = "suggestion"


class SupportRequestCreate(BaseModel):
    event_id: Optional[str] = None
    request_type: SupportType = SupportType.support
    subject: str = Field(..., min_length=3, max_length=255)
    description: str = Field(..., min_length=5, max_length=2000)


class SupportStatusUpdate(BaseModel):
    status: str = Field(..., pattern="^(open|in_review|resolved)$")
    admin_notes: Optional[str] = Field(default=None, max_length=1000)


class SupportRequestResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    event_id: Optional[str] = None
    request_type: str
    subject: str
    description: str
    status: str
    admin_notes: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class ModerationDecision(BaseModel):
    status: str = Field(..., pattern="^(approved|rejected|hidden)$")
    is_testimonial: Optional[bool] = None
    clear_reports: bool = False


class FaqItem(BaseModel):
    id: str
    question: str
    answer: str
    category: str
