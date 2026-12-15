"""Integration tests for Customer Experience module (Gallery, Reviews, Stories, Support, Moderation)."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.database import Base, get_db
from app.main import app

TEST_DATABASE_URL = "sqlite:///:memory:"
engine = create_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def setup_db(monkeypatch):
    from app.models import budget, creative_studio, customer_experience, event, event_day, plan, task, user, vendor  # noqa: F401

    prev_override = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = override_get_db
    Base.metadata.create_all(bind=engine)
    monkeypatch.setattr(settings, "admin_emails", "admin@orchestrix.test")
    yield
    Base.metadata.drop_all(bind=engine)
    if prev_override is None:
        app.dependency_overrides.pop(get_db, None)
    else:
        app.dependency_overrides[get_db] = prev_override


def _auth_client(email: str, name: str = "User") -> TestClient:
    c = TestClient(app)
    r = c.post(
        "/api/v1/auth/register",
        json={"email": email, "name": name, "password": "password123"},
    )
    assert r.status_code == 201
    c.headers["Authorization"] = f"Bearer {r.json()['access_token']}"
    return c


def _create_event(client: TestClient) -> str:
    r = client.post(
        "/api/v1/events/",
        json={
            "name": "Pune Courtyard Wedding",
            "event_type": "wedding",
            "planning_mode": "manual",
            "event_date": "2027-06-20",
            "location": "Pune",
            "guest_count": 200,
            "total_budget": 400000,
        },
    )
    assert r.status_code == 201
    return r.json()["id"]


def test_gallery_secure_uploads_before_after_and_moderation():
    anon = TestClient(app)
    assert anon.get("/api/v1/community/gallery").status_code == 401
    assert anon.get("/api/v1/community/faqs").status_code == 200

    user_a = _auth_client("user_a@example.com", "Aditi")
    user_b = _auth_client("user_b@example.com", "Rohan")
    admin = _auth_client("admin@orchestrix.test", "Moderator")

    # Unsafe SVG/javascript upload rejected
    bad_svg = user_a.post(
        "/api/v1/community/gallery",
        json={
            "title": "Unsafe",
            "event_type": "wedding",
            "description": "Trying SVG upload",
            "image_url": "data:image/svg+xml;base64,PHN2Zz4=",
        },
    )
    assert bad_svg.status_code == 422

    # Valid PNG before-and-after submission stays pending for public until approved
    tiny_png = "data:image/png;base64,iVBORw0KGgo="
    created = user_a.post(
        "/api/v1/community/gallery",
        json={
            "title": "Courtyard Transformation",
            "event_type": "wedding",
            "decor_style": "Floral Canopy",
            "description": "Empty courtyard transformed into marigold mandap.",
            "before_image_url": tiny_png,
            "after_image_url": tiny_png,
            "is_before_after": True,
        },
    )
    assert created.status_code == 201
    item_id = created.json()["id"]
    assert created.json()["moderation_status"] == "pending"

    # Author sees own pending entry; User B does not yet
    assert len(user_a.get("/api/v1/community/gallery").json()) == 1
    assert len(user_b.get("/api/v1/community/gallery").json()) == 0

    # Non-admin cannot moderate (403)
    assert (
        user_b.patch(
            f"/api/v1/community/moderation/gallery/{item_id}",
            json={"status": "approved"},
        ).status_code
        == 403
    )

    # Admin approves -> now visible to User B
    mod = admin.patch(
        f"/api/v1/community/moderation/gallery/{item_id}",
        json={"status": "approved"},
    )
    assert mod.status_code == 200
    assert mod.json()["moderation_status"] == "approved"
    assert len(user_b.get("/api/v1/community/gallery?before_after=true").json()) == 1


def test_verified_reviews_testimonials_reporting_stories_and_support():
    user = _auth_client("verified@example.com", "Meera")
    other = _auth_client("other@example.com", "Vikram")
    admin = _auth_client("admin@orchestrix.test", "Admin")

    # Testimonial without a real owned event is rejected (403)
    unverified_test = other.post(
        "/api/v1/community/reviews",
        json={
            "target_type": "platform",
            "rating": 5,
            "title": "Unverified quote",
            "comment": "Trying to post testimonial without owning an event.",
            "is_testimonial": True,
        },
    )
    assert unverified_test.status_code == 403

    # With owned event -> verified testimonial succeeds
    ev_id = _create_event(user)
    rev = user.post(
        "/api/v1/community/reviews",
        json={
            "event_id": ev_id,
            "target_type": "platform",
            "rating": 5,
            "title": "PlanForge caught our budget overrun",
            "comment": "Prevented an infeasible deposit split before booking.",
            "is_testimonial": True,
        },
    )
    assert rev.status_code == 201
    assert rev.json()["is_verified_customer"] is True
    rev_id = rev.json()["id"]

    # Reporting flags review; Admin resolves and clears report
    rep = other.post(f"/api/v1/community/reviews/{rev_id}/report", json={"reason": "Spam check"})
    assert rep.status_code == 200
    assert rep.json()["moderation_status"] == "flagged"
    assert rep.json()["report_count"] == 1

    cleared = admin.patch(
        f"/api/v1/community/moderation/reviews/{rev_id}",
        json={"status": "approved", "clear_reports": True},
    )
    assert cleared.status_code == 200
    assert cleared.json()["report_count"] == 0
    assert cleared.json()["moderation_status"] == "approved"

    # Success story & Support ticket tracking
    story = user.post(
        "/api/v1/community/stories",
        json={
            "event_id": ev_id,
            "title": "Zero overrun Pune wedding",
            "event_type": "wedding",
            "budget_range": "INR 3.5L - 4L",
            "services_used": "AI Planner, PlanForge, Google Places Vendors",
            "challenges": "Tight catering ceiling after venue deposit",
            "solutions": "Scaled variable decor via PlanForge preview",
            "outcome": "Delivered on schedule within budget",
        },
    )
    assert story.status_code == 201

    ticket = user.post(
        "/api/v1/community/support",
        json={
            "event_id": ev_id,
            "request_type": "suggestion",
            "subject": "Export checklist PDF",
            "description": "Would love a print button on the live checklist.",
        },
    )
    assert ticket.status_code == 201
    ticket_id = ticket.json()["id"]

    resolved = admin.patch(
        f"/api/v1/community/moderation/support/{ticket_id}",
        json={"status": "resolved", "admin_notes": "Added to Q1 roadmap."},
    )
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "resolved"
    assert len(user.get("/api/v1/community/support").json()) == 1
