"""Pydantic schemas for Event-Day Assistant (Command Center, Run-of-Show, Notifications, Emergency)."""
from __future__ import annotations

from datetime import datetime
import re
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.event_day import (
    EmergencyCategory,
    NotificationChannel,
    NotificationSeverity,
    ScheduleItemStatus,
)

_TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


class RunOfShowBase(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    start_time: str = Field(..., description="24-hour HH:MM start time")
    end_time: str = Field(..., description="24-hour HH:MM end time")
    responsible_person: Optional[str] = Field(default=None, max_length=255)
    status: ScheduleItemStatus = ScheduleItemStatus.pending
    task_id: Optional[str] = None
    depends_on_item_id: Optional[str] = None
    notes: Optional[str] = None

    @field_validator("title")
    @classmethod
    def clean_title(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Schedule item title cannot be empty.")
        return clean

    @field_validator("start_time", "end_time")
    @classmethod
    def validate_hhmm(cls, v: str) -> str:
        clean = v.strip()
        if not _TIME_RE.match(clean):
            raise ValueError("Time must be in 24-hour HH:MM format.")
        return clean

    @model_validator(mode="after")
    def validate_time_order(self) -> "RunOfShowBase":
        if self.end_time <= self.start_time:
            raise ValueError("End time must be later than start time.")
        return self


class RunOfShowCreate(RunOfShowBase):
    pass


class RunOfShowUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    responsible_person: Optional[str] = Field(default=None, max_length=255)
    status: Optional[ScheduleItemStatus] = None
    task_id: Optional[str] = None
    depends_on_item_id: Optional[str] = None
    notes: Optional[str] = None

    @field_validator("start_time", "end_time")
    @classmethod
    def validate_optional_hhmm(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        clean = v.strip()
        if not _TIME_RE.match(clean):
            raise ValueError("Time must be in 24-hour HH:MM format.")
        return clean


class RunOfShowResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    event_id: str
    task_id: Optional[str] = None
    title: str
    start_time: str
    end_time: str
    responsible_person: Optional[str] = None
    status: str
    depends_on_item_id: Optional[str] = None
    notes: Optional[str] = None
    has_conflict: bool = False
    conflict_reason: Optional[str] = None


class ScheduleConflictOut(BaseModel):
    item_id: str
    related_item_id: Optional[str] = None
    kind: str  # "overlap" | "dependency_order"
    message: str


class EventNotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    event_id: str
    channel: NotificationChannel | str
    category: str
    severity: NotificationSeverity | str
    title: str
    message: str
    is_read: bool
    created_at: Optional[datetime] = None


class EmergencyPlanCreate(BaseModel):
    category: EmergencyCategory = EmergencyCategory.other
    title: str = Field(..., min_length=1, max_length=255)
    contact_name: Optional[str] = Field(default=None, max_length=255)
    contact_phone: Optional[str] = Field(default=None, max_length=50)
    action_plan: str = Field(..., min_length=1, max_length=2000)

    @field_validator("title", "action_plan")
    @classmethod
    def not_blank(cls, v: str) -> str:
        clean = v.strip()
        if not clean:
            raise ValueError("Field cannot be empty.")
        return clean


class EmergencyPlanUpdate(BaseModel):
    category: Optional[EmergencyCategory] = None
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    contact_name: Optional[str] = Field(default=None, max_length=255)
    contact_phone: Optional[str] = Field(default=None, max_length=50)
    action_plan: Optional[str] = Field(default=None, min_length=1, max_length=2000)


class EmergencyPlanResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    event_id: str
    category: str
    title: str
    contact_name: Optional[str] = None
    contact_phone: Optional[str] = None
    action_plan: str
    created_at: Optional[datetime] = None


class EventDayBudgetSnapshot(BaseModel):
    total_budget: float
    total_allocated: float
    total_spent: float
    remaining_budget: float
    is_over_budget: bool


class EventDayTaskStats(BaseModel):
    total: int
    pending: int
    in_progress: int
    completed: int
    overdue_or_delayed: int


class EventDayVendorContact(BaseModel):
    id: str
    name: str
    category: str
    booking_status: str
    contact_name: Optional[str] = None
    contact_phone: Optional[str] = None
    contact_email: Optional[str] = None
    website_uri: Optional[str] = None
    google_maps_uri: Optional[str] = None


class EventDayCountdown(BaseModel):
    event_date: str
    days_remaining: int
    phase_label: str  # "Event Day" | "Upcoming" | "Post-Event"


class CommandCenterResponse(BaseModel):
    event_id: str
    event_name: str
    event_type: str
    event_status: str
    location: str
    guest_count: int
    countdown: EventDayCountdown
    budget: EventDayBudgetSnapshot
    task_stats: EventDayTaskStats
    schedule: List[RunOfShowResponse]
    conflicts: List[ScheduleConflictOut]
    vendor_contacts: List[EventDayVendorContact]
    notifications: List[EventNotificationOut]
    emergency_items: List[EmergencyPlanResponse]


class AssistantRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=1500)

    @field_validator("question")
    @classmethod
    def clean_question(cls, v: str) -> str:
        clean = v.strip()
        if len(clean) < 2:
            raise ValueError("Enter a question or issue description.")
        return clean


class AssistantResponse(BaseModel):
    answer: str
    recommended_actions: List[str]
    referenced_facts: List[str]
    used_ai: bool
    fallback_reason: Optional[str] = None
    caution_notice: str
