"""Creative Studio SQLAlchemy model."""
import uuid

from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, String, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class CreativeDesign(Base):
    __tablename__ = "creative_designs"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    event_id = Column(String, ForeignKey("events.id", ondelete="SET NULL"), nullable=True, index=True)
    design_type = Column(String(32), nullable=False)  # theme | decor | invitation | moodboard | poster
    title = Column(String(255), nullable=False)
    event_type = Column(String(64), nullable=False, default="other")
    budget_tier = Column(String(32), nullable=False, default="balanced")
    target_budget = Column(Float, nullable=True)
    content_json = Column(Text, nullable=False)  # Serialized JSON concept details
    image_data_url = Column(Text, nullable=True)  # Optional persisted AI visual output
    used_ai = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User")
    event = relationship("Event", back_populates="creative_designs")
