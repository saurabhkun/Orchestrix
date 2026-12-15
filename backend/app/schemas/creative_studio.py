"""Pydantic schemas for Creative Studio."""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, field_validator


class DesignType(str, Enum):
    theme = "theme"
    decor = "decor"
    invitation = "invitation"
    moodboard = "moodboard"
    poster = "poster"


class BudgetTier(str, Enum):
    economy = "economy"
    balanced = "balanced"
    premium = "premium"


class CreativeGenerateRequest(BaseModel):
    design_type: DesignType = DesignType.theme
    event_id: Optional[str] = None
    event_name: Optional[str] = Field(default=None, max_length=200)
    event_type: str = Field(default="wedding", max_length=64)
    audience: Optional[str] = Field(default=None, max_length=250)
    location: Optional[str] = Field(default=None, max_length=250)
    event_date: Optional[str] = Field(default=None, max_length=40)
    target_budget: Optional[float] = Field(default=None, ge=0)
    budget_tier: BudgetTier = BudgetTier.balanced
    preferences: Optional[str] = Field(default=None, max_length=600)
    creative_direction: Optional[str] = Field(default=None, max_length=120)
    sub_category: Optional[str] = Field(default=None, max_length=80)  # e.g., hackathon, workshop, college_fest, wedding


class ColorSwatch(BaseModel):
    name: str
    hex: str
    role: str = "accent"


class DecorSection(BaseModel):
    stage: str
    lighting: str
    flowers: str
    backdrops: str
    table_arrangements: str


class BudgetAlternative(BaseModel):
    area: str
    premium_option: str
    affordable_alternative: str
    estimated_saving_pct: str
    cost_assumption: str


class CreativeContentPayload(BaseModel):
    theme_name: str
    description: str
    visual_direction: str
    typography: Dict[str, str] = Field(default_factory=dict)  # heading, body, accent
    colors: List[ColorSwatch] = Field(default_factory=list)
    decor: Optional[DecorSection] = None
    moodboard_references: List[str] = Field(default_factory=list)
    budget_alternatives: List[BudgetAlternative] = Field(default_factory=list)
    cost_assumptions: List[str] = Field(default_factory=list)
    # Editable Invitation / Poster copy fields
    headline: str = ""
    subtitle: str = ""
    date_text: str = ""
    venue_text: str = ""
    rsvp_text: str = ""
    cta_text: str = ""
    disclaimer: str = "AI-generated creative concept and cost assumptions are illustrative only — not verified vendor quotations."


class CreativeGenerateResponse(BaseModel):
    design_type: DesignType
    title: str
    event_type: str
    audience: Optional[str] = None
    budget_tier: BudgetTier
    target_budget: Optional[float] = None
    content: CreativeContentPayload
    used_ai: bool
    fallback_reason: Optional[str] = None


class VisualPreviewRequest(BaseModel):
    prompt: str = Field(..., min_length=5, max_length=600)
    design_type: DesignType = DesignType.moodboard


class VisualPreviewResponse(BaseModel):
    image_data_url: str
    model_used: str
    disclaimer: str = "AI-generated visual concept for inspiration only."


class CreativeDesignCreate(BaseModel):
    event_id: Optional[str] = None
    design_type: DesignType
    title: str = Field(..., min_length=1, max_length=255)
    event_type: str = Field(default="other", max_length=64)
    budget_tier: BudgetTier = BudgetTier.balanced
    target_budget: Optional[float] = Field(default=None, ge=0)
    content: Dict[str, Any]
    image_data_url: Optional[str] = Field(default=None, max_length=2_500_000)
    used_ai: bool = False

    @field_validator("title")
    @classmethod
    def clean_title(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Design title cannot be empty.")
        return clean


class CreativeDesignUpdate(BaseModel):
    event_id: Optional[str] = None
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    budget_tier: Optional[BudgetTier] = None
    target_budget: Optional[float] = Field(default=None, ge=0)
    content: Optional[Dict[str, Any]] = None
    image_data_url: Optional[str] = Field(default=None, max_length=2_500_000)


class CreativeDesignResponse(BaseModel):
    id: str
    user_id: str
    event_id: Optional[str] = None
    design_type: str
    title: str
    event_type: str
    budget_tier: str
    target_budget: Optional[float] = None
    content: Dict[str, Any]
    image_data_url: Optional[str] = None
    used_ai: bool
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
