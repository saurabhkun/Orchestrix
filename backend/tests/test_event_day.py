"""Integration tests for Event-Day Assistant module."""
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.services.groq_service import groq_service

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
def setup_db():
    from app.models import budget, event, event_day, plan, task, user, vendor  # noqa: F401

    prev_override = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = override_get_db
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)
    if prev_override is None:
        app.dependency_overrides.pop(get_db, None)
    else:
        app.dependency_overrides[get_db] = prev_override


def _auth_client(email: str = "organizer@example.com") -> TestClient:
    c = TestClient(app)
    r = c.post(
        "/api/v1/auth/register",
        json={"email": email, "name": "Organizer", "password": "password123"},
    )
    assert r.status_code == 201
    c.headers["Authorization"] = f"Bearer {r.json()['access_token']}"
    return c


def _create_event(client: TestClient, ev_date: str | None = None) -> str:
    target = ev_date or date.today().isoformat()
    r = client.post(
        "/api/v1/events/",
        json={
            "name": "Annual Tech Summit",
            "event_type": "corporate",
            "planning_mode": "manual",
            "event_date": target,
            "location": "Bengaluru",
            "guest_count": 200,
            "total_budget": 400000,
        },
    )
    assert r.status_code == 201
    return r.json()["id"]


def test_event_day_auth_and_ownership_enforced():
    anon = TestClient(app)
    assert anon.get("/api/v1/events/fake-id/event-day/command-center").status_code == 401

    owner = _auth_client("owner@example.com")
    event_id = _create_event(owner)

    other = _auth_client("intruder@example.com")
    assert other.get(f"/api/v1/events/{event_id}/event-day/command-center").status_code == 404
    assert (
        other.post(
            f"/api/v1/events/{event_id}/event-day/schedule",
            json={"title": "Keynote", "start_time": "10:00", "end_time": "11:00"},
        ).status_code
        == 404
    )


def test_run_of_show_crud_and_conflict_detection():
    client = _auth_client()
    event_id = _create_event(client)

    # Invalid end_time <= start_time rejected
    bad = client.post(
        f"/api/v1/events/{event_id}/event-day/schedule",
        json={"title": "Invalid", "start_time": "12:00", "end_time": "11:00"},
    )
    assert bad.status_code == 422

    # Slot A: 09:00 - 10:30
    r1 = client.post(
        f"/api/v1/events/{event_id}/event-day/schedule",
        json={
            "title": "Stage & Sound Check",
            "start_time": "09:00",
            "end_time": "10:30",
            "responsible_person": "Aarav",
            "status": "in_progress",
        },
    )
    assert r1.status_code == 201
    slot_a = r1.json()
    assert slot_a["has_conflict"] is False

    # Slot B: 10:00 - 11:00 depending on Slot A -> triggers BOTH overlap AND dependency_order conflict
    r2 = client.post(
        f"/api/v1/events/{event_id}/event-day/schedule",
        json={
            "title": "Opening Keynote",
            "start_time": "10:00",
            "end_time": "11:00",
            "responsible_person": "Meera",
            "depends_on_item_id": slot_a["id"],
        },
    )
    assert r2.status_code == 201
    slot_b = r2.json()
    assert slot_b["has_conflict"] is True
    assert "Overlaps" in slot_b["conflict_reason"]

    # Fix Slot B to 10:30 - 11:30 -> conflict clears
    upd = client.put(
        f"/api/v1/events/{event_id}/event-day/schedule/{slot_b['id']}",
        json={"start_time": "10:30", "end_time": "11:30", "status": "completed"},
    )
    assert upd.status_code == 200
    assert upd.json()["has_conflict"] is False

    # Delete Slot A
    assert client.delete(f"/api/v1/events/{event_id}/event-day/schedule/{slot_a['id']}").status_code == 204


def test_command_center_notifications_emergency_and_assistant(monkeypatch):
    client = _auth_client()
    event_id = _create_event(client, ev_date=date.today().isoformat())

    # Create an overdue task so notification sync captures it
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    t_resp = client.post(
        f"/api/v1/events/{event_id}/tasks/",
        json={"name": "Confirm badge printing", "priority": "critical", "due_date": yesterday},
    )
    assert t_resp.status_code == 201

    # Seed default emergency contingency cards + add custom backup vendor
    seed_resp = client.post(f"/api/v1/events/{event_id}/event-day/emergency/seed-defaults")
    assert seed_resp.status_code == 200
    assert len(seed_resp.json()) >= 3

    em_resp = client.post(
        f"/api/v1/events/{event_id}/event-day/emergency",
        json={
            "category": "backup_vendor",
            "title": "Backup Caterer - Spice Garden",
            "contact_name": "Ramesh",
            "contact_phone": "+91 9876543210",
            "action_plan": "Call Ramesh if primary caterer misses load-in by 08:00.",
        },
    )
    assert em_resp.status_code == 201

    # Command center returns aggregated countdown, stats, notifications, emergency items
    cc = client.get(f"/api/v1/events/{event_id}/event-day/command-center")
    assert cc.status_code == 200
    data = cc.json()
    assert data["countdown"]["phase_label"] == "Event Day"
    assert data["task_stats"]["overdue_or_delayed"] == 1
    assert len(data["notifications"]) >= 1
    assert len(data["emergency_items"]) >= 4

    # Calling command-center again does not duplicate notifications
    notif_count_before = len(data["notifications"])
    cc2 = client.get(f"/api/v1/events/{event_id}/event-day/command-center").json()
    assert len(cc2["notifications"]) == notif_count_before

    # Mark all notifications read
    assert client.post(f"/api/v1/events/{event_id}/event-day/notifications/read-all").status_code == 200
    cc3 = client.get(f"/api/v1/events/{event_id}/event-day/command-center").json()
    assert all(n["is_read"] is True for n in cc3["notifications"])

    # Deterministic fallback assistant (Groq unavailable)
    monkeypatch.setattr(groq_service, "_available", False)
    fb = client.post(
        f"/api/v1/events/{event_id}/event-day/assistant",
        json={"question": "Primary caterer is delayed, what should I do?"},
    )
    assert fb.status_code == 200
    assert fb.json()["used_ai"] is False
    assert "Spice Garden" in fb.json()["recommended_actions"][0]

    # Mocked Groq assistant (used_ai=True)
    monkeypatch.setattr(groq_service, "_available", True)
    monkeypatch.setattr(
        groq_service,
        "chat_json",
        lambda messages, *, label="": {
            "answer": "Call backup caterer Ramesh (+91 9876543210) while holding INR 400,000 budget.",
            "recommended_actions": ["Call Spice Garden", "Hold non-essential spend"],
            "referenced_facts": ["Remaining budget: INR 400,000"],
        },
    )
    ai_resp = client.post(
        f"/api/v1/events/{event_id}/event-day/assistant",
        json={"question": "Caterer cancelled"},
    )
    assert ai_resp.status_code == 200
    assert ai_resp.json()["used_ai"] is True
    assert "Ramesh" in ai_resp.json()["answer"]
