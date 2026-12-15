"""
API integration tests using TestClient.
"""
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event as sqlalchemy_event
from sqlalchemy.orm import sessionmaker

from app.main import app
from app.database import Base, get_db
from app.models.budget import BudgetCategory, Expense
from app.models.plan import PlanVersion
from app.models.task import Task, TaskDependency, TaskStatus
from app.services import event_service, replan_service

# Use in-memory SQLite for tests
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
    """Create tables before each test and drop them after."""
    from app.models import user, event, budget, task, vendor, plan  # noqa
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def client():
    c = TestClient(app)
    resp = c.post(
        "/api/v1/auth/register",
        json={"email": "testuser@example.com", "name": "Test User", "password": "password123"}
    )
    token = resp.json()["access_token"]
    c.headers["Authorization"] = f"Bearer {token}"
    return c


def add_task_dependency_chain(event_id, task_count=10):
    db = TestingSessionLocal()
    try:
        tasks = [
            Task(
                event_id=event_id,
                name=f"Dependency task {index}",
                due_date=(date.today() + timedelta(days=30 + index)).isoformat(),
                duration_days=1,
            )
            for index in range(task_count)
        ]
        db.add_all(tasks)
        db.flush()
        db.add_all(
            TaskDependency(task_id=tasks[index].id, depends_on_id=tasks[index - 1].id)
            for index in range(1, task_count)
        )
        db.commit()
        return [task.id for task in tasks]
    finally:
        db.close()


@pytest.fixture
def sample_event_data():
    return {
        "name": "Test Birthday Party",
        "event_type": "birthday",
        "event_date": "2027-06-15",
        "location": "Mumbai",
        "guest_count": 50,
        "total_budget": 100000.0,
        "description": "A fun birthday party",
        "preferences": "Outdoor setting preferred",
    }


class TestHealthEndpoint:
    def test_health_check(self, client):
        response = client.get("/api/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "ok"
        assert data["planforge"] == "active"
        assert "groq_available" in data
        assert "ai_available" in data

    def test_health_check_reflects_groq_availability(self, client, monkeypatch):
        from app.services.groq_service import groq_service

        monkeypatch.setattr(groq_service, "_available", True)
        response = client.get("/api/health")
        assert response.status_code == 200
        data = response.json()
        assert data["groq_available"] is True
        assert data["ai_available"] is True
        assert data["gemini_available"] is True

        monkeypatch.setattr(groq_service, "_available", False)
        response = client.get("/api/health")
        assert response.status_code == 200
        data = response.json()
        assert data["groq_available"] is False
        assert data["ai_available"] is False
        assert data["gemini_available"] is False


class TestEventAPI:
    def test_create_event_success(self, client, sample_event_data):
        response = client.post("/api/v1/events/", json=sample_event_data)
        assert response.status_code == 201
        data = response.json()
        assert data["name"] == "Test Birthday Party"
        assert data["event_type"] == "birthday"
        assert "id" in data
        assert "feasibility" in data

    def test_create_event_invalid_budget(self, client):
        data = {
            "name": "Bad Event",
            "event_type": "birthday",
            "event_date": "2027-06-15",
            "location": "Delhi",
            "guest_count": 10,
            "total_budget": -1000,
        }
        response = client.post("/api/v1/events/", json=data)
        assert response.status_code == 422  # Validation error

    def test_create_event_empty_name(self, client):
        data = {
            "name": "   ",
            "event_type": "birthday",
            "event_date": "2027-06-15",
            "location": "Delhi",
            "guest_count": 10,
            "total_budget": 50000,
        }
        response = client.post("/api/v1/events/", json=data)
        assert response.status_code == 422

    def test_list_events(self, client, sample_event_data):
        client.post("/api/v1/events/", json=sample_event_data)
        response = client.get("/api/v1/events/")
        assert response.status_code == 200
        assert isinstance(response.json(), list)
        assert len(response.json()) >= 1

    def test_list_events_preserves_summary_calculations(self, client, sample_event_data):
        sample_event_data["planning_mode"] = "manual"
        create_response = client.post("/api/v1/events/", json=sample_event_data)
        assert create_response.status_code == 201
        event_id = create_response.json()["id"]

        db = TestingSessionLocal()
        try:
            db.add_all([
                BudgetCategory(event_id=event_id, name="Venue", allocated_amount=300.0),
                Expense(event_id=event_id, name="Catering", estimated_cost=100.0, actual_cost=75.0, is_paid=True),
                Expense(event_id=event_id, name="Decor", estimated_cost=20.0, is_paid=True),
                Expense(event_id=event_id, name="Pending Lighting", estimated_cost=500.0, is_paid=False),
                Task(event_id=event_id, name="Confirm venue", status=TaskStatus.completed),
                Task(event_id=event_id, name="Send invitations", status=TaskStatus.pending),
                PlanVersion(
                    event_id=event_id,
                    version_number=2,
                    plan_data="{}",
                    feasibility_status="needs_review",
                ),
            ])
            db.commit()
        finally:
            db.close()

        response = client.get("/api/v1/events/")
        assert response.status_code == 200
        summary = next(event for event in response.json() if event["id"] == event_id)
        detail = client.get(f"/api/v1/events/{event_id}").json()
        budget_summary = client.get(f"/api/v1/events/{event_id}/budget/").json()
        assert summary["actual_expenses"] == detail["actual_expenses"] == budget_summary["actual_expenses"] == 95.0
        assert summary == {
            "id": event_id,
            "name": sample_event_data["name"],
            "event_type": sample_event_data["event_type"],
            "planning_mode": "manual",
            "event_date": sample_event_data["event_date"],
            "location": sample_event_data["location"],
            "guest_count": sample_event_data["guest_count"],
            "total_budget": sample_event_data["total_budget"],
            "allocated_budget": 300.0,
            "unallocated_budget": 99700.0,
            "actual_expenses": 95.0,
            "unspent_budget": 99905.0,
            "remaining_budget": 99905.0,
            "description": sample_event_data["description"],
            "preferences": sample_event_data["preferences"],
            "status": "active",
            "days_remaining": summary["days_remaining"],
            "task_count": 2,
            "completed_tasks": 1,
            "feasibility_status": "needs_review",
        }

    def test_list_event_query_count_does_not_grow_with_event_count(self, client, sample_event_data, monkeypatch):
        monkeypatch.setitem(app.dependency_overrides, get_db, override_get_db)
        sample_event_data["planning_mode"] = "manual"
        assert client.post("/api/v1/events/", json=sample_event_data).status_code == 201

        query_count = {"total": 0}

        def count_query(conn, cursor, statement, parameters, context, executemany):
            query_count["total"] += 1

        sqlalchemy_event.listen(engine, "before_cursor_execute", count_query)
        try:
            one_event_response = client.get("/api/v1/events/")
            one_event_queries = query_count["total"]

            for index in range(9):
                payload = {**sample_event_data, "name": f"Additional event {index}"}
                assert client.post("/api/v1/events/", json=payload).status_code == 201

            query_count["total"] = 0
            ten_event_response = client.get("/api/v1/events/")
            ten_event_queries = query_count["total"]
        finally:
            sqlalchemy_event.remove(engine, "before_cursor_execute", count_query)

        assert one_event_response.status_code == 200
        assert len(one_event_response.json()) == 1
        assert ten_event_response.status_code == 200
        assert len(ten_event_response.json()) == 10
        assert one_event_queries == ten_event_queries == 6

    def test_get_event_not_found(self, client):
        response = client.get("/api/v1/events/nonexistent-id")
        assert response.status_code == 404

    def test_get_event_after_create(self, client, sample_event_data):
        create_resp = client.post("/api/v1/events/", json=sample_event_data)
        event_id = create_resp.json()["id"]
        get_resp = client.get(f"/api/v1/events/{event_id}")
        assert get_resp.status_code == 200
        assert get_resp.json()["name"] == "Test Birthday Party"
        assert get_resp.json()["preferences"] == "Outdoor setting preferred"

    def test_update_event_returns_and_persists_preferences(self, client, sample_event_data):
        create_resp = client.post("/api/v1/events/", json=sample_event_data)
        event_id = create_resp.json()["id"]
        upd_resp = client.put(
            f"/api/v1/events/{event_id}",
            json={"name": "Updated Birthday Party", "preferences": "Quiet acoustic music after 9 PM"},
        )
        assert upd_resp.status_code == 200
        assert upd_resp.json()["preferences"] == "Quiet acoustic music after 9 PM"
        list_resp = client.get("/api/v1/events/")
        assert list_resp.status_code == 200
        matched = next(e for e in list_resp.json() if e["id"] == event_id)
        assert matched["preferences"] == "Quiet acoustic music after 9 PM"

    def test_validate_plan(self, client, sample_event_data):
        create_resp = client.post("/api/v1/events/", json=sample_event_data)
        event_id = create_resp.json()["id"]
        validate_resp = client.post(f"/api/v1/events/{event_id}/validate")
        assert validate_resp.status_code == 200
        data = validate_resp.json()
        assert "is_feasible" in data
        assert "budget" in data
        assert "scheduling" in data

    def test_delete_event_success(self, client, sample_event_data):
        create_resp = client.post("/api/v1/events/", json=sample_event_data)
        assert create_resp.status_code == 201
        event_id = create_resp.json()["id"]

        del_resp = client.delete(f"/api/v1/events/{event_id}")
        assert del_resp.status_code == 204

        get_resp = client.get(f"/api/v1/events/{event_id}")
        assert get_resp.status_code == 404

        list_resp = client.get("/api/v1/events/")
        assert list_resp.status_code == 200
        assert not any(e["id"] == event_id for e in list_resp.json())

    def test_delete_event_not_found(self, client):
        del_resp = client.delete("/api/v1/events/nonexistent-id")
        assert del_resp.status_code == 404

    def test_delete_event_cascades_safely(self, client, sample_event_data):
        create_resp = client.post("/api/v1/events/", json=sample_event_data)
        event_id = create_resp.json()["id"]

        # Add task and dependency
        t1_resp = client.post(f"/api/v1/events/{event_id}/tasks/", json={"name": "Task 1", "priority": "high"})
        t2_resp = client.post(f"/api/v1/events/{event_id}/tasks/", json={"name": "Task 2", "priority": "medium"})
        t1_id = t1_resp.json()["id"]
        t2_id = t2_resp.json()["id"]

        client.post(f"/api/v1/events/{event_id}/tasks/{t2_id}/dependencies", json={"depends_on_id": t1_id})

        # Add expense
        client.post(f"/api/v1/events/{event_id}/budget/expenses", json={"name": "Test Expense", "estimated_cost": 500.0})

        # Add vendor
        client.post(f"/api/v1/events/{event_id}/vendors/", json={"category": "Catering", "vendor_name": "Test Caterer"})

        # Delete event
        del_resp = client.delete(f"/api/v1/events/{event_id}")
        assert del_resp.status_code == 204

        # Verify associated records are cleared
        from app.models.task import Task, TaskDependency
        from app.models.budget import BudgetCategory, Expense
        from app.models.vendor import Vendor
        from app.models.plan import ActivityRecord, PlanVersion

        db = TestingSessionLocal()
        try:
            assert db.query(Task).filter(Task.event_id == event_id).count() == 0
            assert db.query(TaskDependency).filter(
                (TaskDependency.task_id.in_([t1_id, t2_id])) | (TaskDependency.depends_on_id.in_([t1_id, t2_id]))
            ).count() == 0
            assert db.query(BudgetCategory).filter(BudgetCategory.event_id == event_id).count() == 0
            assert db.query(Expense).filter(Expense.event_id == event_id).count() == 0
            assert db.query(Vendor).filter(Vendor.event_id == event_id).count() == 0
            assert db.query(ActivityRecord).filter(ActivityRecord.event_id == event_id).count() == 0
            assert db.query(PlanVersion).filter(PlanVersion.event_id == event_id).count() == 0
        finally:
            db.close()


class TestBudgetAPI:
    def _create_event(self, client, data):
        resp = client.post("/api/v1/events/", json=data)
        return resp.json()["id"]

    def test_get_budget_summary(self, client, sample_event_data):
        event_id = self._create_event(client, sample_event_data)
        resp = client.get(f"/api/v1/events/{event_id}/budget/")
        assert resp.status_code == 200
        data = resp.json()
        assert "total_budget" in data
        assert "allocated_budget" in data
        assert "categories" in data

    def test_add_expense(self, client, sample_event_data):
        event_id = self._create_event(client, sample_event_data)
        expense_data = {
            "name": "DJ Equipment",
            "estimated_cost": 5000.0,
            "vendor_name": "Sound Co",
        }
        resp = client.post(f"/api/v1/events/{event_id}/budget/expenses", json=expense_data)
        assert resp.status_code == 201
        assert resp.json()["name"] == "DJ Equipment"


class TestTaskAPI:
    def _create_event(self, client, data):
        resp = client.post("/api/v1/events/", json=data)
        return resp.json()["id"]

    def test_list_tasks(self, client, sample_event_data):
        event_id = self._create_event(client, sample_event_data)
        resp = client.get(f"/api/v1/events/{event_id}/tasks/")
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)

    def test_list_tasks_batches_dependency_loading(
        self, client, sample_event_data, monkeypatch
    ):
        event_id = self._create_event(
            client, {**sample_event_data, "planning_mode": "manual"}
        )
        task_ids = add_task_dependency_chain(event_id)
        monkeypatch.setitem(app.dependency_overrides, get_db, override_get_db)
        query_count = {"total": 0, "dependency_selects": 0}

        def count_query(conn, cursor, statement, parameters, context, executemany):
            if statement.lstrip().upper().startswith("SELECT"):
                query_count["total"] += 1
                if "task_dependencies" in statement.lower():
                    query_count["dependency_selects"] += 1

        sqlalchemy_event.listen(engine, "before_cursor_execute", count_query)
        try:
            response = client.get(f"/api/v1/events/{event_id}/tasks/")
        finally:
            sqlalchemy_event.remove(engine, "before_cursor_execute", count_query)

        assert response.status_code == 200
        tasks = response.json()
        assert [task["id"] for task in tasks] == task_ids
        assert tasks[0]["dependency_ids"] == []
        assert [
            task["dependency_ids"] for task in tasks[1:]
        ] == [[task_ids[index]] for index in range(9)]
        assert query_count == {"total": 4, "dependency_selects": 1}

    def test_plan_validation_batches_dependency_loading(
        self, client, sample_event_data, monkeypatch
    ):
        event_data = {**sample_event_data, "planning_mode": "manual"}
        event_id = self._create_event(client, event_data)
        task_ids = add_task_dependency_chain(event_id)
        monkeypatch.setitem(app.dependency_overrides, get_db, override_get_db)
        query_count = {"total": 0, "dependency_selects": 0}

        def count_query(conn, cursor, statement, parameters, context, executemany):
            if statement.lstrip().upper().startswith("SELECT"):
                query_count["total"] += 1
                if "task_dependencies" in statement.lower():
                    query_count["dependency_selects"] += 1

        sqlalchemy_event.listen(engine, "before_cursor_execute", count_query)
        try:
            response = client.post(f"/api/v1/events/{event_id}/validate")
        finally:
            sqlalchemy_event.remove(engine, "before_cursor_execute", count_query)

        assert response.status_code == 200
        schedule = response.json()["scheduling"]["schedule"]
        assert schedule[task_ids[1]]["start_date"] > schedule[task_ids[0]]["end_date"]
        assert query_count["dependency_selects"] == 1
        assert query_count["total"] <= 8

    def test_create_task(self, client, sample_event_data):
        event_id = self._create_event(client, sample_event_data)
        task_data = {
            "name": "Book Venue",
            "description": "Reserve the party venue",
            "priority": "high",
            "duration_days": 2,
        }
        resp = client.post(f"/api/v1/events/{event_id}/tasks/", json=task_data)
        assert resp.status_code == 201
        assert resp.json()["name"] == "Book Venue"

    def test_update_task_status(self, client, sample_event_data):
        event_id = self._create_event(client, sample_event_data)
        # Get existing tasks
        tasks = client.get(f"/api/v1/events/{event_id}/tasks/").json()
        if tasks:
            task_id = tasks[0]["id"]
            resp = client.patch(
                f"/api/v1/events/{event_id}/tasks/{task_id}/status",
                json={"status": "completed"}
            )
            assert resp.status_code == 200
            assert resp.json()["status"] == "completed"


class TestReplanAPI:
    def _create_event(self, client, data):
        resp = client.post("/api/v1/events/", json=data)
        return resp.json()["id"]

    def _add_financial_exposure(self, client, event_id):
        expense_response = client.post(
            f"/api/v1/events/{event_id}/budget/expenses",
            json={
                "name": "Recorded spending",
                "estimated_cost": 46000,
                "actual_cost": 46000,
                "is_paid": True,
            },
        )
        assert expense_response.status_code == 201

        for status, cost in [
            ("booked", 25000),
            ("confirmed", 50000),
            ("cancelled", 90000),
            ("negotiating", 80000),
        ]:
            response = client.post(
                f"/api/v1/events/{event_id}/vendors/",
                json={
                    "category": f"{status} vendor",
                    "estimated_cost": cost,
                    "booking_status": status,
                },
            )
            assert response.status_code == 201

    def test_replan_preview_generated(self, client, sample_event_data):
        event_id = self._create_event(client, sample_event_data)
        replan_req = {
            "change_description": "Reduce budget to 80000",
            "new_budget": 80000.0,
        }
        resp = client.post(f"/api/v1/events/{event_id}/replan/preview", json=replan_req)
        assert resp.status_code == 200
        data = resp.json()
        assert "preview_token" in data
        assert "original_plan" in data
        assert "revised_plan" in data
        assert "feasibility_status" in data

    def test_replan_preview_batches_dependency_loading(
        self, client, sample_event_data, monkeypatch
    ):
        event_data = {**sample_event_data, "planning_mode": "manual"}
        event_id = self._create_event(client, event_data)
        task_ids = add_task_dependency_chain(event_id)
        monkeypatch.setitem(app.dependency_overrides, get_db, override_get_db)
        query_count = {"total": 0, "dependency_selects": 0}

        def count_query(conn, cursor, statement, parameters, context, executemany):
            if statement.lstrip().upper().startswith("SELECT"):
                query_count["total"] += 1
                if "task_dependencies" in statement.lower():
                    query_count["dependency_selects"] += 1

        sqlalchemy_event.listen(engine, "before_cursor_execute", count_query)
        try:
            response = client.post(
                f"/api/v1/events/{event_id}/replan/preview",
                json={
                    "change_description": "Keep the event budget unchanged",
                    "new_guest_count": event_data["guest_count"] + 1,
                },
            )
        finally:
            sqlalchemy_event.remove(engine, "before_cursor_execute", count_query)

        assert response.status_code == 200
        schedule = response.json()["feasibility_details"]["scheduling"]["schedule"]
        assert schedule[task_ids[1]]["start_date"] > schedule[task_ids[0]]["end_date"]
        assert query_count["dependency_selects"] == 1
        assert query_count["total"] <= 12

    def test_replan_preview_unexpected_error_is_generic(
        self, client, sample_event_data, monkeypatch, caplog
    ):
        event_id = self._create_event(client, sample_event_data)
        internal_detail = "sensitive failure detail"

        def fail_preview(*args, **kwargs):
            raise RuntimeError(internal_detail)

        monkeypatch.setattr(replan_service, "preview_replan", fail_preview)
        response = client.post(
            f"/api/v1/events/{event_id}/replan/preview",
            json={"change_description": "Change the event budget"},
        )

        assert response.status_code == 500
        assert response.json()["detail"] == "Replan preview failed"
        assert internal_detail not in response.text
        assert "Unexpected error during replan preview" in caplog.text
        assert internal_detail not in caplog.text

    def test_replan_accept_unexpected_error_is_generic(
        self, client, sample_event_data, monkeypatch, caplog
    ):
        event_id = self._create_event(client, sample_event_data)
        internal_detail = "sensitive failure detail"

        def fail_accept(*args, **kwargs):
            raise RuntimeError(internal_detail)

        monkeypatch.setattr(replan_service, "accept_replan", fail_accept)
        response = client.post(
            f"/api/v1/events/{event_id}/replan/accept",
            json={"preview_token": "preview-token"},
        )

        assert response.status_code == 500
        assert response.json()["detail"] == "Failed to accept replan"
        assert internal_detail not in response.text
        assert "Unexpected error while accepting replan" in caplog.text
        assert internal_detail not in caplog.text

    def test_replan_original_unchanged_before_accept(self, client, sample_event_data):
        """Original plan must not be modified before user accepts the replan."""
        event_id = self._create_event(client, sample_event_data)
        original_budget = sample_event_data["total_budget"]

        # Preview a budget reduction
        replan_req = {
            "change_description": "Reduce budget to 50000",
            "new_budget": 50000.0,
        }
        client.post(f"/api/v1/events/{event_id}/replan/preview", json=replan_req)

        # Event budget should still be original
        event_resp = client.get(f"/api/v1/events/{event_id}")
        assert event_resp.json()["total_budget"] == original_budget

    def test_financial_minimum_blocks_infeasible_preview_and_acceptance(
        self, client, sample_event_data
    ):
        event_data = {**sample_event_data, "total_budget": 300000.0}
        event_id = self._create_event(client, event_data)
        self._add_financial_exposure(client, event_id)

        preview_response = client.post(
            f"/api/v1/events/{event_id}/replan/preview",
            json={
                "change_description": "Reduce the budget to 100000",
                "new_budget": 100000.0,
            },
        )
        assert preview_response.status_code == 200
        preview = preview_response.json()
        assert preview["is_feasible"] is False
        assert preview["feasibility_status"] == "infeasible"
        assert preview["financial_feasibility"] == {
            "is_feasible": False,
            "proposed_budget": 100000.0,
            "actual_expenses": 46000.0,
            "vendor_commitments": 75000.0,
            "minimum_budget": 121000.0,
            "shortfall": 21000.0,
        }
        assert "₹21,000" in preview["explanation"]

        accept_response = client.post(
            f"/api/v1/events/{event_id}/replan/accept",
            json={"preview_token": preview["preview_token"]},
        )
        assert accept_response.status_code == 400
        event_after = client.get(f"/api/v1/events/{event_id}").json()
        assert event_after["total_budget"] == 300000.0
        assert event_after["event_date"] == event_data["event_date"]
        assert event_after["guest_count"] == event_data["guest_count"]
        history = client.get(f"/api/v1/events/{event_id}/replan/history").json()
        assert len(history) == 1

    def test_financial_exposure_is_scoped_to_the_selected_event(
        self, client, sample_event_data
    ):
        obligated_event_id = self._create_event(
            client, {**sample_event_data, "total_budget": 300000.0}
        )
        self._add_financial_exposure(client, obligated_event_id)
        other_event_id = self._create_event(
            client,
            {
                **sample_event_data,
                "name": "Independent Event",
                "planning_mode": "manual",
                "total_budget": 300000.0,
            },
        )

        response = client.post(
            f"/api/v1/events/{other_event_id}/replan/preview",
            json={
                "change_description": "Reduce the budget to 100000",
                "new_budget": 100000.0,
            },
        )
        assert response.status_code == 200
        financial = response.json()["financial_feasibility"]
        assert financial["is_feasible"] is True
        assert financial["actual_expenses"] == 0
        assert financial["vendor_commitments"] == 0
        assert financial["minimum_budget"] == 0
        assert financial["shortfall"] == 0

    @pytest.mark.parametrize("proposed_budget", [121000.0, 150000.0])
    def test_financial_minimum_allows_boundary_and_higher_budgets(
        self, client, sample_event_data, proposed_budget
    ):
        event_data = {
            **sample_event_data,
            "planning_mode": "manual",
            "total_budget": 300000.0,
        }
        event_id = self._create_event(client, event_data)
        self._add_financial_exposure(client, event_id)

        response = client.post(
            f"/api/v1/events/{event_id}/replan/preview",
            json={
                "change_description": f"Change the budget to {proposed_budget}",
                "new_budget": proposed_budget,
            },
        )
        assert response.status_code == 200
        preview = response.json()
        assert preview["financial_feasibility"]["is_feasible"] is True
        assert preview["financial_feasibility"]["shortfall"] == 0
        accept_response = client.post(
            f"/api/v1/events/{event_id}/replan/accept",
            json={"preview_token": preview["preview_token"]},
        )
        assert accept_response.status_code == 200
        assert client.get(f"/api/v1/events/{event_id}").json()["total_budget"] == proposed_budget

    def test_replan_preserves_schedule_constraints_and_rejects_acceptance(
        self, client, sample_event_data
    ):
        event_data = {**sample_event_data, "planning_mode": "manual"}
        event_id = self._create_event(client, event_data)
        first_task = client.post(
            f"/api/v1/events/{event_id}/tasks/",
            json={"name": "Complete prerequisite", "duration_days": 3},
        )
        assert first_task.status_code == 201
        dependent_task = client.post(
            f"/api/v1/events/{event_id}/tasks/",
            json={
                "name": "Meet dependent deadline",
                "duration_days": 2,
                "due_date": (date.today() + timedelta(days=2)).isoformat(),
                "dependency_ids": [first_task.json()["id"]],
            },
        )
        assert dependent_task.status_code == 201

        response = client.post(
            f"/api/v1/events/{event_id}/replan/preview",
            json={
                "change_description": "Increase guest count",
                "new_guest_count": event_data["guest_count"] + 25,
            },
        )
        assert response.status_code == 200
        preview = response.json()
        assert preview["revised_plan"]["guest_count"] == event_data["guest_count"] + 25
        assert preview["is_feasible"] is False
        assert preview["feasibility_details"]["scheduling"]["is_feasible"] is False
        assert any(
            deadline["task_id"] == dependent_task.json()["id"]
            for deadline in preview["feasibility_details"]["scheduling"]["impossible_deadlines"]
        )

        accept_response = client.post(
            f"/api/v1/events/{event_id}/replan/accept",
            json={"preview_token": preview["preview_token"]},
        )
        assert accept_response.status_code == 400
        event_after = client.get(f"/api/v1/events/{event_id}").json()
        assert event_after["guest_count"] == event_data["guest_count"]
        assert event_after["event_date"] == event_data["event_date"]

    def test_mandatory_budget_constraint_blocks_replan_acceptance(
        self, client, sample_event_data
    ):
        event_data = {**sample_event_data, "planning_mode": "manual", "total_budget": 300000.0}
        event_id = self._create_event(client, event_data)
        category_response = client.post(
            f"/api/v1/events/{event_id}/budget/categories",
            json={
                "name": "Mandatory venue",
                "allocated_amount": 120000.0,
                "is_mandatory": True,
                "is_fixed": True,
            },
        )
        assert category_response.status_code == 201

        response = client.post(
            f"/api/v1/events/{event_id}/replan/preview",
            json={
                "change_description": "Reduce the budget",
                "new_budget": 100000.0,
            },
        )
        assert response.status_code == 200
        preview = response.json()
        assert preview["is_feasible"] is False
        assert preview["feasibility_details"]["budget"]["is_feasible"] is False

        accept_response = client.post(
            f"/api/v1/events/{event_id}/replan/accept",
            json={"preview_token": preview["preview_token"]},
        )
        assert accept_response.status_code == 400
        assert client.get(f"/api/v1/events/{event_id}").json()["total_budget"] == 300000.0

    def test_mandatory_non_fixed_category_is_never_scaled_during_replan(
        self, client, sample_event_data
    ):
        event_data = {**sample_event_data, "planning_mode": "manual", "total_budget": 200000.0}
        event_id = self._create_event(client, event_data)
        assert client.post(
            f"/api/v1/events/{event_id}/budget/categories",
            json={
                "name": "Mandatory Catering",
                "allocated_amount": 120000.0,
                "is_mandatory": True,
                "is_fixed": False,
            },
        ).status_code == 201
        assert client.post(
            f"/api/v1/events/{event_id}/budget/categories",
            json={
                "name": "Variable Decor",
                "allocated_amount": 80000.0,
                "is_mandatory": False,
                "is_fixed": False,
            },
        ).status_code == 201

        # Infeasible reduction below mandatory amount must keep mandatory amount intact and block accept
        infeasible_preview = client.post(
            f"/api/v1/events/{event_id}/replan/preview",
            json={"change_description": "Cut budget", "new_budget": 100000.0},
        ).json()
        assert infeasible_preview["is_feasible"] is False
        assert infeasible_preview["feasibility_details"]["budget"]["is_feasible"] is False
        mandatory_cat = next(
            c for c in infeasible_preview["revised_plan"]["categories"]
            if c["name"] == "Mandatory Catering"
        )
        assert mandatory_cat["revised_amount"] == 120000.0
        assert client.post(
            f"/api/v1/events/{event_id}/replan/accept",
            json={"preview_token": infeasible_preview["preview_token"]},
        ).status_code == 400

        # Feasible reduction keeps mandatory category at 120,000 and scales variable category to 30,000
        feasible_preview = client.post(
            f"/api/v1/events/{event_id}/replan/preview",
            json={"change_description": "Reduce budget", "new_budget": 150000.0},
        ).json()
        assert feasible_preview["is_feasible"] is True
        cats = {c["name"]: c["revised_amount"] for c in feasible_preview["revised_plan"]["categories"]}
        assert cats["Mandatory Catering"] == 120000.0
        assert cats["Variable Decor"] == 30000.0

    def test_replan_accept_saves_new_version(self, client, sample_event_data):
        """Feasible budget, date, and guest-count revisions can be accepted."""
        event_data = {**sample_event_data, "planning_mode": "manual"}
        event_id = self._create_event(client, event_data)
        revised_date = (date.today() + timedelta(days=365)).isoformat()
        replan_req = {
            "change_description": "Revise budget, date, and guest count",
            "new_budget": 80000.0,
            "new_date": revised_date,
            "new_guest_count": 75,
        }
        preview_resp = client.post(f"/api/v1/events/{event_id}/replan/preview", json=replan_req)
        assert preview_resp.json()["is_feasible"] is True
        token = preview_resp.json()["preview_token"]

        accept_resp = client.post(
            f"/api/v1/events/{event_id}/replan/accept",
            json={"preview_token": token}
        )
        assert accept_resp.status_code == 200
        assert accept_resp.json()["version_number"] >= 2
        revised_event = client.get(f"/api/v1/events/{event_id}").json()
        assert revised_event["total_budget"] == 80000.0
        assert revised_event["event_date"] == revised_date
        assert revised_event["guest_count"] == 75

    def test_get_plan_history(self, client, sample_event_data):
        event_id = self._create_event(client, sample_event_data)
        resp = client.get(f"/api/v1/events/{event_id}/replan/history")
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)
        assert len(resp.json()) >= 1  # Initial version

    def test_replan_preview_and_accept_expose_three_agent_workflow(self, client, sample_event_data):
        event_data = {**sample_event_data, "planning_mode": "manual", "total_budget": 200000.0}
        event_id = self._create_event(client, event_data)
        client.post(
            f"/api/v1/events/{event_id}/budget/categories",
            json={"name": "Venue", "allocated_amount": 120000.0, "is_mandatory": True, "is_fixed": True},
        )
        client.post(
            f"/api/v1/events/{event_id}/budget/categories",
            json={"name": "Decor", "allocated_amount": 80000.0, "is_mandatory": False, "is_fixed": False},
        )

        preview_resp = client.post(
            f"/api/v1/events/{event_id}/replan/preview",
            json={"change_description": "Cut budget to 150000", "new_budget": 150000.0},
        )
        assert preview_resp.status_code == 200
        preview = preview_resp.json()
        assert "agent_workflow" in preview
        agents = [step["agent"] for step in preview["agent_workflow"]["agent_trace"]]
        assert "Mastermind" in agents
        assert "Workhorse" in agents
        assert "Devil's Advocate" in agents
        assert preview["agent_workflow"]["revision_rounds"] == 1

        accept_resp = client.post(
            f"/api/v1/events/{event_id}/replan/accept",
            json={"preview_token": preview["preview_token"]},
        )
        assert accept_resp.status_code == 200

        details_resp = client.get(f"/api/v1/events/{event_id}/plan-details")
        assert details_resp.status_code == 200
        details = details_resp.json()
        assert details["version_number"] >= 2
        assert details["agent_workflow"]["revision_rounds"] == 1

    def test_replan_preview_token_survives_memory_reset_via_db_persistence(self, client, sample_event_data):
        event_data = {**sample_event_data, "planning_mode": "manual", "total_budget": 100000.0}
        event_id = self._create_event(client, event_data)

        preview_resp = client.post(
            f"/api/v1/events/{event_id}/replan/preview",
            json={"change_description": "Increase budget to 120000", "new_budget": 120000.0},
        )
        assert preview_resp.status_code == 200
        token = preview_resp.json()["preview_token"]

        # Simulate serverless cold start / separate worker where in-memory dict is empty
        replan_service._replan_previews.clear()

        accept_resp = client.post(
            f"/api/v1/events/{event_id}/replan/accept",
            json={"preview_token": token},
        )
        assert accept_resp.status_code == 200
        assert client.get(f"/api/v1/events/{event_id}").json()["total_budget"] == 120000.0

        # One-time token cannot be reused after acceptance
        reuse_resp = client.post(
            f"/api/v1/events/{event_id}/replan/accept",
            json={"preview_token": token},
        )
        assert reuse_resp.status_code == 400


class TestManualAndAIDraftPlanner:
    def test_event_creation_unexpected_error_is_generic(
        self, client, sample_event_data, monkeypatch, caplog
    ):
        internal_detail = "sensitive failure detail"

        def fail_create(*args, **kwargs):
            raise RuntimeError(internal_detail)

        monkeypatch.setattr(event_service, "create_event", fail_create)
        response = client.post("/api/v1/events/", json=sample_event_data)

        assert response.status_code == 500
        assert response.json()["detail"] == "Failed to create event"
        assert internal_detail not in response.text
        assert "Unexpected error creating event" in caplog.text
        assert internal_detail not in caplog.text

    def test_ai_draft_unexpected_error_is_generic(self, client, monkeypatch, caplog):
        internal_detail = "sensitive failure detail"

        def fail_draft(*args, **kwargs):
            raise RuntimeError(internal_detail)

        monkeypatch.setattr(event_service, "generate_ai_draft", fail_draft)
        response = client.post(
            "/api/v1/events/ai-draft",
            json={
                "name": "Graduation Fest",
                "event_type": "college_fest",
                "event_date": "2027-10-15",
                "location": "Auditorium",
                "guest_count": 300,
                "total_budget": 300000.0,
            },
        )

        assert response.status_code == 500
        assert response.json()["detail"] == "Failed to generate draft plan"
        assert internal_detail not in response.text
        assert "Unexpected error generating AI draft" in caplog.text
        assert internal_detail not in caplog.text

    def test_create_manual_event_no_autogenerated_items(self, client):
        """Manual mode must create an event without invoking LLM or autogenerating tasks/categories."""
        manual_data = {
            "name": "Community Cleanliness Drive",
            "event_type": "community",
            "planning_mode": "manual",
            "event_date": "2027-08-20",
            "location": "Central Park",
            "guest_count": 80,
            "total_budget": 50000.0,
            "description": "Volunteer clean-up drive",
        }
        resp = client.post("/api/v1/events/", json=manual_data)
        assert resp.status_code == 201
        data = resp.json()
        assert data["planning_mode"] == "manual"
        assert data["is_ai_generated"] is False
        event_id = data["id"]

        # Tasks must be empty for manual event
        tasks_resp = client.get(f"/api/v1/events/{event_id}/tasks/")
        assert tasks_resp.status_code == 200
        assert len(tasks_resp.json()) == 0

        # Categories must be empty for manual event
        budget_resp = client.get(f"/api/v1/events/{event_id}/budget/")
        assert budget_resp.status_code == 200
        b_data = budget_resp.json()
        assert len(b_data["categories"]) == 0
        assert b_data["allocated_budget"] == 0
        assert b_data["unallocated_budget"] == 50000.0
        assert b_data["unspent_budget"] == 50000.0

    def test_generate_ai_draft_preview(self, client):
        """AI draft endpoint produces structured plan draft with staggered deadlines."""
        draft_req = {
            "name": "Graduation Fest 2027",
            "event_type": "college_fest",
            "event_date": "2027-10-15",
            "location": "Auditorium",
            "guest_count": 300,
            "total_budget": 300000.0,
        }
        resp = client.post("/api/v1/events/ai-draft", json=draft_req)
        assert resp.status_code == 200
        data = resp.json()
        assert "theme" in data
        assert "budget_categories" in data
        assert len(data["budget_categories"]) > 0
        assert "tasks" in data
        assert len(data["tasks"]) > 0
        assert "validation" in data

        # Check that preparation task deadlines are staggered before the event date
        for task in data["tasks"]:
            assert "due_date" in task
            assert task["due_date"] <= "2027-10-15"

        # Check three-agent workflow, risks, recommendations & estimated notice
        assert "agent_workflow" in data
        trace_agents = {step["agent"] for step in data["agent_workflow"]["agent_trace"]}
        assert {"Mastermind", "Workhorse", "Devil's Advocate"}.issubset(trace_agents)
        assert isinstance(data["risks"], list)
        assert isinstance(data["recommendations"], list)
        assert "estimates" in data["estimated_notice"].lower()

    def test_create_ai_event_persists_dependencies_and_plan_details(self, client):
        """AI draft approval persists depends_on_indices as TaskDependency rows and stores agent workflow."""
        draft_req = {
            "name": "Orchestrix Tech Summit",
            "event_type": "corporate",
            "event_date": "2027-10-15",
            "location": "Hyderabad",
            "guest_count": 200,
            "total_budget": 400000.0,
        }
        draft = client.post("/api/v1/events/ai-draft", json=draft_req).json()

        create_payload = {
            **draft_req,
            "planning_mode": "ai",
            "initial_categories": draft["budget_categories"],
            "initial_tasks": draft["tasks"],
            "initial_vendors": draft["vendor_categories"],
            "plan_metadata": {
                "theme": draft["theme"],
                "description": draft["description"],
                "planning_notes": draft["planning_notes"],
                "is_ai_generated": draft["is_ai_generated"],
                "agent_workflow": draft["agent_workflow"],
            },
        }
        create_resp = client.post("/api/v1/events/", json=create_payload)
        assert create_resp.status_code == 201
        event_id = create_resp.json()["id"]

        tasks = client.get(f"/api/v1/events/{event_id}/tasks/").json()
        assert any(len(t["dependency_ids"]) > 0 for t in tasks)

        details_resp = client.get(f"/api/v1/events/{event_id}/plan-details")
        assert details_resp.status_code == 200
        details = details_resp.json()
        assert details["agent_workflow"] is not None
        assert len(details["agent_workflow"]["agent_trace"]) >= 3
        assert "scheduling" in details["validation"]
        assert len(details["validation"]["scheduling"]["schedule"]) == len(tasks)

        # Unauthenticated access to plan-details must return 401
        unauth = TestClient(app).get(f"/api/v1/events/{event_id}/plan-details")
        assert unauth.status_code == 401

    def test_create_ai_event_with_approved_draft(self, client):
        """User can submit an approved/edited draft to create an AI event."""
        approved_data = {
            "name": "Customized AI Birthday",
            "event_type": "birthday",
            "planning_mode": "ai",
            "event_date": "2027-11-20",
            "location": "Banquet Hall",
            "guest_count": 40,
            "total_budget": 60000.0,
            "initial_categories": [
                {"name": "Venue & Cake", "allocated_amount": 25000.0, "is_mandatory": True},
                {"name": "Entertainment", "allocated_amount": 15000.0, "is_mandatory": False},
            ],
            "initial_tasks": [
                {"name": "Reserve Hall", "priority": "high", "due_date": "2027-11-01", "duration_days": 2},
                {"name": "Order Theme Cake", "priority": "medium", "due_date": "2027-11-10", "duration_days": 1},
            ],
        }
        resp = client.post("/api/v1/events/", json=approved_data)
        assert resp.status_code == 201
        event_id = resp.json()["id"]

        # Verify initial approved items persisted
        tasks_resp = client.get(f"/api/v1/events/{event_id}/tasks/")
        assert len(tasks_resp.json()) == 2
        assert tasks_resp.json()[0]["name"] == "Reserve Hall"

        budget_resp = client.get(f"/api/v1/events/{event_id}/budget/")
        assert len(budget_resp.json()["categories"]) == 2
        assert budget_resp.json()["allocated_budget"] == 40000.0
        assert budget_resp.json()["unallocated_budget"] == 20000.0

    def test_create_event_validates_initial_task_schedule(self, client):
        """Event creation must run PlanForge schedule validation on initial tasks."""
        near_event_date = (date.today() + timedelta(days=2)).isoformat()
        payload = {
            "name": "Impossible Timeline Gala",
            "event_type": "corporate",
            "planning_mode": "manual",
            "event_date": near_event_date,
            "location": "Convention Center",
            "guest_count": 100,
            "total_budget": 100000.0,
            "initial_tasks": [
                {
                    "name": "Stage Fabrication",
                    "priority": "critical",
                    "duration_days": 10,
                    "due_date": near_event_date,
                }
            ],
        }
        resp = client.post("/api/v1/events/", json=payload)
        assert resp.status_code == 201
        data = resp.json()
        assert data["feasibility"]["is_feasible"] is False
        assert data["feasibility"]["overall_status"] == "infeasible"
        assert data["feasibility"]["scheduling"]["is_feasible"] is False
        assert len(data["feasibility"]["scheduling"]["impossible_deadlines"]) >= 1

    def test_ai_draft_rejects_invalid_boundary_inputs(self, client):
        resp = client.post(
            "/api/v1/events/ai-draft",
            json={
                "name": "Invalid Boundary Event",
                "event_type": "other",
                "event_date": "not-a-date",
                "location": "Delhi",
                "guest_count": 0,
                "total_budget": -5000.0,
            },
        )
        assert resp.status_code == 422
