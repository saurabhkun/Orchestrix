"""Customer Experience SQLAlchemy models (Gallery, Before/After, Reviews, Stories, Support)."""
import uuid

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class GalleryItem(Base):
    __tablename__ = "gallery_items"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    event_id = Column(String, ForeignKey("events.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(255), nullable=False)
    event_type = Column(String(64), nullable=False, default="wedding", index=True)
    decor_style = Column(String(120), nullable=True)
    description = Column(Text, nullable=False)
    image_url = Column(Text, nullable=True)
    before_image_url = Column(Text, nullable=True)
    after_image_url = Column(Text, nullable=True)
    is_before_after = Column(Boolean, nullable=False, default=False)
    moderation_status = Column(String(32), nullable=False, default="pending", index=True)  # pending|approved|rejected
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User")


class CustomerReview(Base):
    __tablename__ = "customer_reviews"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    event_id = Column(String, ForeignKey("events.id", ondelete="SET NULL"), nullable=True)
    vendor_id = Column(String, ForeignKey("vendors.id", ondelete="SET NULL"), nullable=True)
    target_type = Column(String(32), nullable=False, default="platform")  # platform|vendor
    vendor_name = Column(String(255), nullable=True)
    rating = Column(Integer, nullable=False)
    title = Column(String(255), nullable=False)
    comment = Column(Text, nullable=False)
    is_testimonial = Column(Boolean, nullable=False, default=False)
    is_verified_customer = Column(Boolean, nullable=False, default=False)
    moderation_status = Column(String(32), nullable=False, default="approved", index=True)  # approved|flagged|hidden
    report_count = Column(Integer, nullable=False, default=0)
    report_reason = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User")


class SuccessStory(Base):
    __tablename__ = "success_stories"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    event_id = Column(String, ForeignKey("events.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(255), nullable=False)
    event_type = Column(String(64), nullable=False, default="wedding", index=True)
    budget_range = Column(String(120), nullable=False)
    services_used = Column(Text, nullable=False)
    challenges = Column(Text, nullable=False)
    solutions = Column(Text, nullable=False)
    outcome = Column(Text, nullable=False)
    moderation_status = Column(String(32), nullable=False, default="pending", index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User")


class SupportRequest(Base):
    __tablename__ = "support_requests"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    event_id = Column(String, ForeignKey("events.id", ondelete="SET NULL"), nullable=True)
    request_type = Column(String(32), nullable=False, default="support")  # support|complaint|suggestion
    subject = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    status = Column(String(32), nullable=False, default="open")  # open|in_review|resolved
    admin_notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    user = relationship("User")
