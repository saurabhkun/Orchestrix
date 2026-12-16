"""Authentication and authorization isolation tests."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.main import app
from app.database import Base, get_db
from app.models.event import Event, EventType, EventStatus

# In-memory test db
TEST_DATABASE_URL = "sqlite:///./test_orchestrix.db"
engine = create_engine(TEST_DATABASE_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(autouse=True)
def setup_db():
    from app.models import user, event, budget, task, vendor, plan  # noqa
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def client():
    return TestClient(app)


def register_user(client: TestClient, email: str, name: str, password: str = "password123"):
    resp = client.post(
        "/api/v1/auth/register",
        json={"email": email, "name": name, "password": password}
    )
    assert resp.status_code == 201
    return resp.json()["access_token"]


class TestAuthEndpoints:
    def test_register_success(self, client):
        resp = client.post(
            "/api/v1/auth/register",
            json={"email": "alice@example.com", "name": "Alice Organizer", "password": "securepassword"}
        )
        assert resp.status_code == 201
        data = resp.json()
        assert "access_token" in data
        assert data["user"]["email"] == "alice@example.com"
        assert data["user"]["name"] == "Alice Organizer"
        # Check that HttpOnly cookie is set
        assert "access_token" in resp.cookies

    def test_register_duplicate_email(self, client):
        register_user(client, "alice@example.com", "Alice")
        resp = client.post(
            "/api/v1/auth/register",
            json={"email": "ALICE@example.com", "name": "Alice 2", "password": "password123"}
        )
        assert resp.status_code == 400
        assert "already exists" in resp.json()["detail"]

    def test_register_short_password(self, client):
        resp = client.post(
            "/api/v1/auth/register",
            json={"email": "bob@example.com", "name": "Bob", "password": "123"}
        )
        assert resp.status_code == 400

    def test_login_success(self, client):
        register_user(client, "alice@example.com", "Alice", "mypassword123")
        resp = client.post(
            "/api/v1/auth/login",
            json={"email": "alice@example.com", "password": "mypassword123"}
        )
        assert resp.status_code == 200
        assert "access_token" in resp.json()
        assert "access_token" in resp.cookies

    def test_auth_cookie_security_attributes_match_when_set_and_cleared(
        self, client, monkeypatch
    ):
        monkeypatch.setattr(settings, "cookie_secure", True)
        monkeypatch.setattr(settings, "cookie_samesite", "none")

        register_response = client.post(
            "/api/v1/auth/register",
            json={
                "email": "cookie@example.com",
                "name": "Cookie User",
                "password": "password123",
            },
        )
        assert register_response.status_code == 201
        set_cookie = register_response.headers["set-cookie"].lower()
        assert "; httponly" in set_cookie
        assert "; secure" in set_cookie
        assert "; samesite=none" in set_cookie

        logout_response = client.post("/api/v1/auth/logout")
        assert logout_response.status_code == 200
        clear_cookie = logout_response.headers["set-cookie"].lower()
        assert "; httponly" in clear_cookie
        assert "; secure" in clear_cookie
        assert "; samesite=none" in clear_cookie
        assert "max-age=0" in clear_cookie

    def test_login_wrong_password(self, client):
        register_user(client, "alice@example.com", "Alice", "mypassword123")
        resp = client.post(
            "/api/v1/auth/login",
            json={"email": "alice@example.com", "password": "wrongpassword"}
        )
        assert resp.status_code == 401

    def test_get_me_authenticated(self, client):
        token = register_user(client, "alice@example.com", "Alice")
        # Test with Bearer header
        resp = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert resp.status_code == 200
        assert resp.json()["email"] == "alice@example.com"

    def test_get_me_unauthenticated(self, client):
        resp = client.get("/api/v1/auth/me")
        assert resp.status_code == 401


class TestUnauthenticatedAccess:
    """Verify that unauthenticated requests to event resources return 401."""

    def test_events_require_auth(self, client):
        assert client.get("/api/v1/events/").status_code == 401
        assert client.post("/api/v1/events/", json={"name": "Test"}).status_code == 401
        assert client.get("/api/v1/events/some-id").status_code == 401
        assert client.put("/api/v1/events/some-id", json={"name": "Test"}).status_code == 401
        assert client.delete("/api/v1/events/some-id").status_code == 401
        assert client.post("/api/v1/events/some-id/validate").status_code == 401

    def test_nested_resources_require_auth(self, client):
        assert client.get("/api/v1/events/some-id/budget/").status_code == 401
        assert client.get("/api/v1/events/some-id/tasks/").status_code == 401
        assert client.get("/api/v1/events/some-id/vendors/").status_code == 401
        assert client.post("/api/v1/events/some-id/replan/preview", json={}).status_code == 401


class TestCrossUserDataIsolation:
    """Verify that User B cannot view, modify, or delete User A's events and resources."""

    @pytest.fixture
    def setup_users_and_event(self, client):
        client.cookies.clear()
        token_a = register_user(client, "user_a@example.com", "User A")
        client.cookies.clear()
        token_b = register_user(client, "user_b@example.com", "User B")
        client.cookies.clear()

        # User A creates an event
        resp_a = client.post(
            "/api/v1/events/",
            headers={"Authorization": f"Bearer {token_a}"},
            json={
                "name": "User A Private Gala",
                "event_type": "corporate",
                "event_date": "2027-10-10",
                "location": "A-City",
                "guest_count": 100,
                "total_budget": 500000.0,
            }
        )
        assert resp_a.status_code == 201
        event_a_id = resp_a.json()["id"]

        # User A creates task and expense
        task_resp = client.post(
            f"/api/v1/events/{event_a_id}/tasks/",
            headers={"Authorization": f"Bearer {token_a}"},
            json={"name": "Confidential Task", "priority": "high"}
        )
        task_a_id = task_resp.json()["id"]

        expense_resp = client.post(
            f"/api/v1/events/{event_a_id}/budget/expenses",
            headers={"Authorization": f"Bearer {token_a}"},
            json={"name": "Secret Expense", "estimated_cost": 25000.0}
        )
        expense_a_id = expense_resp.json()["id"]

        return {
            "token_a": token_a,
            "token_b": token_b,
            "event_a_id": event_a_id,
            "task_a_id": task_a_id,
            "expense_a_id": expense_a_id,
        }

    def test_list_events_isolation(self, client, setup_users_and_event):
        data = setup_users_and_event
        # User A lists events -> sees event A
        resp_a = client.get("/api/v1/events/", headers={"Authorization": f"Bearer {data['token_a']}"})
        assert resp_a.status_code == 200
        assert any(e["id"] == data["event_a_id"] for e in resp_a.json())

        # User B lists events -> does NOT see event A
        resp_b = client.get("/api/v1/events/", headers={"Authorization": f"Bearer {data['token_b']}"})
        assert resp_b.status_code == 200
        assert resp_b.json() == []

    def test_cross_user_get_event_forbidden(self, client, setup_users_and_event):
        data = setup_users_and_event
        # User B tries to get User A's event -> returns 404
        resp = client.get(
            f"/api/v1/events/{data['event_a_id']}",
            headers={"Authorization": f"Bearer {data['token_b']}"}
        )
        assert resp.status_code == 404

    def test_cross_user_update_event_forbidden(self, client, setup_users_and_event):
        data = setup_users_and_event
        resp = client.put(
            f"/api/v1/events/{data['event_a_id']}",
            headers={"Authorization": f"Bearer {data['token_b']}"},
            json={"name": "Hacked Event Name"}
        )
        assert resp.status_code == 404

    def test_cross_user_delete_event_forbidden(self, client, setup_users_and_event):
        data = setup_users_and_event
        resp = client.delete(
            f"/api/v1/events/{data['event_a_id']}",
            headers={"Authorization": f"Bearer {data['token_b']}"}
        )
        assert resp.status_code == 404

        # Confirm event A still exists for User A
        resp_a = client.get(
            f"/api/v1/events/{data['event_a_id']}",
            headers={"Authorization": f"Bearer {data['token_a']}"}
        )
        assert resp_a.status_code == 200

    def test_cross_user_budget_forbidden(self, client, setup_users_and_event):
        data = setup_users_and_event
        resp = client.get(
            f"/api/v1/events/{data['event_a_id']}/budget/",
            headers={"Authorization": f"Bearer {data['token_b']}"}
        )
        assert resp.status_code == 404

        resp_exp = client.post(
            f"/api/v1/events/{data['event_a_id']}/budget/expenses",
            headers={"Authorization": f"Bearer {data['token_b']}"},
            json={"name": "Illegal Expense", "estimated_cost": 100.0}
        )
        assert resp_exp.status_code == 404

    def test_cross_user_tasks_forbidden(self, client, setup_users_and_event):
        data = setup_users_and_event
        resp = client.get(
            f"/api/v1/events/{data['event_a_id']}/tasks/",
            headers={"Authorization": f"Bearer {data['token_b']}"}
        )
        assert resp.status_code == 404

        resp_patch = client.patch(
            f"/api/v1/events/{data['event_a_id']}/tasks/{data['task_a_id']}/status",
            headers={"Authorization": f"Bearer {data['token_b']}"},
            json={"status": "completed"}
        )
        assert resp_patch.status_code == 404

    def test_legacy_null_user_event_never_exposed(self, client):
        """Preserve existing events with NULL ownership, but never expose them through API."""
        # Insert event with user_id = None directly in DB
        db = TestingSessionLocal()
        legacy_event = Event(
            id="legacy-null-event",
            name="Legacy Unassigned Event",
            event_type=EventType.other,
            event_date="2027-12-31",
            location="Legacy Hall",
            guest_count=50,
            total_budget=50000,
            status=EventStatus.active,
            user_id=None,
        )
        db.add(legacy_event)
        db.commit()
        db.close()

        # User logs in
        token = register_user(client, "newuser@example.com", "New User")

        # Check list_events
        list_resp = client.get("/api/v1/events/", headers={"Authorization": f"Bearer {token}"})
        assert list_resp.status_code == 200
        assert not any(e["id"] == "legacy-null-event" for e in list_resp.json())

        # Check direct get
        get_resp = client.get("/api/v1/events/legacy-null-event", headers={"Authorization": f"Bearer {token}"})
        assert get_resp.status_code == 404

    def test_demo_evaluator_login_and_manual_credentials(self, client):
        """Both one-click demo-login and manual evaluator credentials authenticate cleanly."""
        demo_resp = client.post("/api/v1/auth/demo-login")
        assert demo_resp.status_code == 200
        demo_data = demo_resp.json()
        assert demo_data["user"]["email"] == "evaluator@orchestrix.ai"
        assert demo_data["access_token"]

        me_resp = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {demo_data['access_token']}"},
        )
        assert me_resp.status_code == 200
        assert me_resp.json()["email"] == "evaluator@orchestrix.ai"

        manual_resp = client.post(
            "/api/v1/auth/login",
            json={"email": "evaluator@orchestrix.ai", "password": "OrchestrixDemo@2026"},
        )
        assert manual_resp.status_code == 200
        assert manual_resp.json()["user"]["email"] == "evaluator@orchestrix.ai"

    def test_evaluator_seed_runs_once_is_idempotent_and_isolates_other_users(self, client):
        """3 realistic demo events are seeded once for evaluator only, never duplicated, and never leak."""
        other_token = register_user(client, "other-user@example.com", "Other User")
        other_events_before = client.get(
            "/api/v1/events/",
            headers={"Authorization": f"Bearer {other_token}"},
        )
        assert other_events_before.status_code == 200
        assert other_events_before.json() == []

        # First demo-login seeds 3 realistic demo events
        first_demo = client.post("/api/v1/auth/demo-login")
        assert first_demo.status_code == 200
        eval_token = first_demo.json()["access_token"]
        eval_headers = {"Authorization": f"Bearer {eval_token}"}

        events_resp = client.get("/api/v1/events/", headers=eval_headers)
        assert events_resp.status_code == 200
        events = events_resp.json()
        assert len(events) == 3

        by_name = {ev["name"]: ev for ev in events}
        assert set(by_name.keys()) == {
            "TechNova 2027",
            "Aarav & Ananya Wedding",
            "Riya's 21st Birthday",
        }
        assert by_name["TechNova 2027"]["guest_count"] == 500
        assert by_name["TechNova 2027"]["total_budget"] == 300000.0
        assert by_name["Aarav & Ananya Wedding"]["guest_count"] == 300
        assert by_name["Aarav & Ananya Wedding"]["total_budget"] == 1500000.0
        assert by_name["Riya's 21st Birthday"]["guest_count"] == 80
        assert by_name["Riya's 21st Birthday"]["total_budget"] == 150000.0

        for ev in events:
            assert "DEMO DATA" in (ev.get("description") or "")
            event_id = ev["id"]

            budget_resp = client.get(f"/api/v1/events/{event_id}/budget/", headers=eval_headers)
            assert budget_resp.status_code == 200
            assert len(budget_resp.json()["categories"]) >= 3

            expenses_resp = client.get(f"/api/v1/events/{event_id}/budget/expenses", headers=eval_headers)
            assert expenses_resp.status_code == 200
            assert len(expenses_resp.json()) >= 1

            tasks_resp = client.get(f"/api/v1/events/{event_id}/tasks/", headers=eval_headers)
            assert tasks_resp.status_code == 200
            tasks = tasks_resp.json()
            assert len(tasks) >= 4
            assert any(t["dependency_ids"] for t in tasks)
            assert all(t["status"] != "overdue" for t in tasks)

            vendors_resp = client.get(f"/api/v1/events/{event_id}/vendors/", headers=eval_headers)
            assert vendors_resp.status_code == 200
            vendors = vendors_resp.json()
            assert len(vendors) >= 3
            assert all(v["booking_status"] != "confirmed" for v in vendors)

            plan_resp = client.get(f"/api/v1/events/{event_id}/plan-details", headers=eval_headers)
            assert plan_resp.status_code == 200
            plan_data = plan_resp.json()
            assert plan_data["is_ai_generated"] is False
            assert len(plan_data["agent_workflow"]["risks"]) >= 1

        # Second demo-login & manual password login do NOT duplicate seeded events
        assert client.post("/api/v1/auth/demo-login").status_code == 200
        assert client.post(
            "/api/v1/auth/login",
            json={"email": "evaluator@orchestrix.ai", "password": "OrchestrixDemo@2026"},
        ).status_code == 200

        events_after = client.get("/api/v1/events/", headers=eval_headers)
        assert events_after.status_code == 200
        assert len(events_after.json()) == 3

        # Other user remains completely unaffected and cannot access evaluator's events
        other_events_after = client.get(
            "/api/v1/events/",
            headers={"Authorization": f"Bearer {other_token}"},
        )
        assert other_events_after.status_code == 200
        assert other_events_after.json() == []
        forbidden = client.get(
            f"/api/v1/events/{events[0]['id']}",
            headers={"Authorization": f"Bearer {other_token}"},
        )
        assert forbidden.status_code == 404
