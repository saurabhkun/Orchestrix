"""Pydantic schemas for conversational and voice event planning."""
from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

from app.schemas.event import EventType

LanguagePreference = Literal["auto", "en", "hi", "mr", "hinglish"]


class MandatoryExpenseBrief(BaseModel):
    name: str
    amount: float = Field(..., gt=0)


class ConversationEventBrief(BaseModel):
    name: Optional[str] = None
    event_type: Optional[EventType] = None
    event_date: Optional[str] = None
    location: Optional[str] = None
    guest_count: Optional[int] = None
    total_budget: Optional[float] = None
    description: Optional[str] = None
    preferences: Optional[str] = None
    mandatory_expenses: List[MandatoryExpenseBrief] = Field(default_factory=list)
    inferred_fields: List[str] = Field(default_factory=list)


class ConversationMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=2000)


class ConverseRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    history: List[ConversationMessage] = Field(default_factory=list, max_length=24)
    current_brief: ConversationEventBrief = Field(default_factory=ConversationEventBrief)
    preferred_language: LanguagePreference = "auto"


class ConverseResponse(BaseModel):
    reply: str
    detected_language: Literal["en", "hi", "mr", "hinglish"] = "en"
    updated_brief: ConversationEventBrief
    missing_required: List[str]
    assumptions: List[str] = Field(default_factory=list)
    ready_to_generate: bool = False
    used_ai: bool = False
    fallback_reason: Optional[str] = None


class LiveTokenRequest(BaseModel):
    preferred_language: LanguagePreference = "auto"
    current_brief: ConversationEventBrief = Field(default_factory=ConversationEventBrief)


class LiveTokenResponse(BaseModel):
    token: str
    model: str
    ws_url: str
    expires_at: str
    tools: List[Dict[str, Any]]
    system_instruction: str
