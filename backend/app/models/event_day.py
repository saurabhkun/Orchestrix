"""Event-Day Assistant SQLAlchemy models (Run-of-Show, Notifications, Emergency Plans)."""
import enum
import uuid

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class ScheduleItemStatus(str, enum.Enum):
    pending = "pending"
    in_progress = "in_progress"
    completed = "completed"
    delayed = "delayed"


class NotificationChannel(str, enum.Enum):
    in_app = "in_app"
    email = "email"
    push = "push"


class NotificationSeverity(str, enum.Enum):
    info = "info"
    warning = "warning"
    critical = "critical"


class EmergencyCategory(str, enum.Enum):
    backup_vendor = "backup_vendor"
    power_av = "power_av"
    weather = "weather"
    medical_security = "medical_security"
    escalation = "escalation"
    other = "other"


class RunOfShowItem(Base):
    __tablename__ = "run_of_show_items"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    event_id = Column(String, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    task_id = Column(String, ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(255), nullable=False)
    start_time = Column(String(5), nullable=False)  # HH:MM (24-hour)
    end_time = Column(String(5), nullable=False)    # HH:MM (24-hour)
    responsible_person = Column(String(255), nullable=True)
    status = Column(String(32), nullable=False, default=ScheduleItemStatus.pending.value)
    depends_on_item_id = Column(String, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    event = relationship("Event", back_populates="run_of_show_items")


class EventNotification(Base):
    __tablename__ = "event_notifications"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    event_id = Column(String, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    channel = Column(String(32), nullable=False, default=NotificationChannel.in_app.value)
    category = Column(String(64), nullable=False, default="event_update")
    severity = Column(String(32), nullable=False, default=NotificationSeverity.info.value)
    title = Column(String(255), nullable=False)
    message = Column(Text, nullable=False)
    source_key = Column(String(255), nullable=True, index=True)
    is_read = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    event = relationship("Event", back_populates="notifications")


class EmergencyPlanItem(Base):
    __tablename__ = "emergency_plan_items"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    event_id = Column(String, ForeignKey("events.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(64), nullable=False, default=EmergencyCategory.other.value)
    title = Column(String(255), nullable=False)
    contact_name = Column(String(255), nullable=True)
    contact_phone = Column(String(50), nullable=True)
    action_plan = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    event = relationship("Event", back_populates="emergency_items")
