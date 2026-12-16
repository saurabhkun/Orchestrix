"""Deterministic sample event seeding for the shared hackathon evaluator account."""
from datetime import date, timedelta
import json
from typing import Optional

from sqlalchemy.orm import Session

from app.models.budget import BudgetCategory, Expense
from app.models.event import Event, EventStatus, EventType, PlanningMode
from app.models.plan import PlanVersion
from app.models.task import Task, TaskDependency, TaskPriority, TaskStatus
from app.models.user import User
from app.models.vendor import BookingStatus, Vendor

EVALUATOR_EMAIL = "evaluator@orchestrix.ai"


def seed_evaluator_sample_event_if_empty(db: Session, user: User) -> Optional[Event]:
    """Create one deterministic 'Royal Garden Wedding' sample event if evaluator has no events.

    Idempotent: returns None immediately if the user is not the evaluator or already has an event.
    """
    if (user.email or "").strip().lower() != EVALUATOR_EMAIL:
        return None

    existing = db.query(Event.id).filter(Event.user_id == user.id).first()
    if existing:
        return None

    today = date.today()
    event_date = (today + timedelta(days=60)).isoformat()

    mandatory_payload = json.dumps([
        {"name": "Venue Deposit", "amount": 200000.0, "is_mandatory": True, "is_fixed": True}
    ])

    event = Event(
        user_id=user.id,
        name="Royal Garden Wedding",
        event_type=EventType.wedding,
        planning_mode=PlanningMode.manual,
        event_date=event_date,
        location="Courtyard Grounds, Pune",
        guest_count=250,
        total_budget=500000.0,
        description=(
            "Sample data: 250-guest evening wedding baseline with mandatory venue deposit, "
            "dependency-linked tasks, and deterministic risk checks."
        ),
        preferences="Sample data: Warm marigold florals, courtyard seating, backup generator.",
        mandatory_expenses=mandatory_payload,
        status=EventStatus.active,
    )
    db.add(event)
    db.flush()

    cat_venue = BudgetCategory(
        event_id=event.id,
        name="Venue Deposit",
        allocated_amount=200000.0,
        is_mandatory=True,
        is_fixed=True,
        notes="Mandatory fixed courtyard booking deposit",
    )
    cat_catering = BudgetCategory(
        event_id=event.id,
        name="Catering & Decor",
        allocated_amount=215000.0,
        is_mandatory=False,
        is_fixed=False,
        notes="Sample estimate for 250 guests and floral decor",
    )
    cat_av = BudgetCategory(
        event_id=event.id,
        name="AV & Logistics",
        allocated_amount=85000.0,
        is_mandatory=False,
        is_fixed=False,
        notes="Stage sound, ambient lighting, and generator backup",
    )
    db.add_all([cat_venue, cat_catering, cat_av])
    db.flush()

    db.add_all([
        Expense(
            event_id=event.id,
            category_id=cat_venue.id,
            name="Royal Courtyard Booking Advance",
            estimated_cost=200000.0,
            actual_cost=200000.0,
            is_paid=True,
            vendor_name="Royal Courtyard Grounds",
            notes="Sample data: paid mandatory venue advance",
        ),
        Expense(
            event_id=event.id,
            category_id=cat_av.id,
            name="Stage Lighting & Sound Rig Deposit",
            estimated_cost=45000.0,
            actual_cost=None,
            is_paid=False,
            vendor_name="Deccan Sound & Light",
            notes="Sample data: pending rig deposit",
        ),
    ])

    t1 = Task(
        event_id=event.id,
        name="Confirm Royal Courtyard venue deposit",
        description="Lock courtyard dates and signed venue contract.",
        status=TaskStatus.completed,
        priority=TaskPriority.critical,
        due_date=(today + timedelta(days=2)).isoformat(),
        duration_days=2,
        is_milestone=True,
        assigned_to="Coordinator",
    )
    t2 = Task(
        event_id=event.id,
        name="Finalize marigold floral & mandap layout",
        description="Approve courtyard floral arch and table centerpiece counts.",
        status=TaskStatus.in_progress,
        priority=TaskPriority.high,
        due_date=(today + timedelta(days=4)).isoformat(),
        duration_days=3,
        is_milestone=False,
        assigned_to="Decor Lead",
    )
    t3 = Task(
        event_id=event.id,
        name="Lock 250-guest tasting menu & dietary list",
        description="Confirm per-plate menu, Jain options, and service counters.",
        status=TaskStatus.pending,
        priority=TaskPriority.high,
        due_date=(today + timedelta(days=6)).isoformat(),
        duration_days=4,
        is_milestone=False,
        assigned_to="Catering Lead",
    )
    t4 = Task(
        event_id=event.id,
        name="Schedule AV & lighting rig load-in",
        description="Coordinate stage soundcheck and generator hookup before guest arrival.",
        status=TaskStatus.pending,
        priority=TaskPriority.high,
        due_date=(today + timedelta(days=45)).isoformat(),
        duration_days=2,
        is_milestone=False,
        assigned_to="AV Crew",
    )
    t5 = Task(
        event_id=event.id,
        name="Final guest seating & vendor call sheet",
        description="Freeze arrival timeline and distribute run-of-show to all vendors.",
        status=TaskStatus.pending,
        priority=TaskPriority.medium,
        due_date=(today + timedelta(days=54)).isoformat(),
        duration_days=3,
        is_milestone=True,
        assigned_to="Coordinator",
    )
    db.add_all([t1, t2, t3, t4, t5])
    db.flush()

    db.add_all([
        TaskDependency(task_id=t2.id, depends_on_id=t1.id),
        TaskDependency(task_id=t3.id, depends_on_id=t1.id),
        TaskDependency(task_id=t4.id, depends_on_id=t2.id),
        TaskDependency(task_id=t5.id, depends_on_id=t3.id),
        TaskDependency(task_id=t5.id, depends_on_id=t4.id),
    ])

    db.add_all([
        Vendor(
            event_id=event.id,
            user_id=user.id,
            category="Venue",
            vendor_name="Royal Courtyard Grounds",
            contact_name="Aarav Deshmukh",
            contact_phone="+91-98200-11223",
            estimated_cost=200000.0,
            actual_cost=200000.0,
            booking_status=BookingStatus.confirmed,
            notes="Sample data: mandatory venue deposit confirmed",
        ),
        Vendor(
            event_id=event.id,
            user_id=user.id,
            category="Catering",
            vendor_name="Saffron & Marigold Catering",
            contact_name="Meera Kulkarni",
            contact_phone="+91-98200-33445",
            estimated_cost=165000.0,
            booking_status=BookingStatus.negotiating,
            notes="Sample data: 250-plate dinner quote under review",
        ),
        Vendor(
            event_id=event.id,
            user_id=user.id,
            category="Decor",
            vendor_name="Flora & Loom Decor",
            contact_name="Riya Joshi",
            contact_phone="+91-98200-55667",
            estimated_cost=50000.0,
            booking_status=BookingStatus.contacted,
            notes="Sample data: awaiting floral arch mockup",
        ),
        Vendor(
            event_id=event.id,
            user_id=user.id,
            category="AV & Lighting",
            vendor_name="Deccan Sound & Light",
            contact_name="Kabir Naik",
            contact_phone="+91-98200-77889",
            estimated_cost=85000.0,
            booking_status=BookingStatus.not_contacted,
            notes="Sample data: soundcheck buffer window to be confirmed",
        ),
    ])

    plan_snapshot = {
        "theme": "Royal Garden Wedding",
        "description": event.description,
        "planning_notes": (
            "Sample data seeded deterministically for evaluator review. "
            "Figures are illustrative estimates, not AI-generated or verified vendor quotes."
        ),
        "is_ai_generated": False,
        "agent_workflow": {
            "verdict": "needs_revision",
            "risks": [
                {
                    "severity": "high",
                    "category": "timeline",
                    "title": "AV setup buffer",
                    "description": "AV setup has no buffer before guest arrival",
                    "mitigation": "Move soundcheck and lighting rig setup 1 day before guest arrival.",
                    "source": "deterministic_seed",
                }
            ],
            "recommendations": [
                "Confirm AV load-in window at least 24 hours prior to guest arrival.",
                "Finalize 250-guest catering quote before locking decor extras.",
            ],
            "missed_requirements": [
                "Backup silent generator for outdoor courtyard lighting",
            ],
            "workflow_trace": [
                {
                    "agent": "System Seed",
                    "role": "Deterministic Sample Baseline",
                    "round": 1,
                    "status": "completed",
                    "summary": "Seeded Royal Garden Wedding sample data (is_ai_generated=false).",
                }
            ],
        },
    }

    db.add(
        PlanVersion(
            event_id=event.id,
            version_number=1,
            is_active=True,
            plan_data=json.dumps(plan_snapshot),
            feasibility_status="feasible",
            change_summary="Initial deterministic sample baseline (Sample data)",
            created_by="system_seed",
        )
    )

    db.commit()
    db.refresh(event)
    return event
