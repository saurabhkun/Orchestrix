"""Deterministic multi-event demo seeding for the shared hackathon evaluator account."""
from datetime import date, timedelta
import json
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.budget import BudgetCategory, Expense
from app.models.event import Event, EventStatus, EventType, PlanningMode
from app.models.plan import ActivityRecord, PlanVersion
from app.models.task import Task, TaskDependency, TaskPriority, TaskStatus
from app.models.user import User
from app.models.vendor import BookingStatus, Vendor

EVALUATOR_EMAIL = "evaluator@orchestrix.ai"


def _seed_single_demo_event(
    db: Session,
    *,
    user_id: str,
    name: str,
    event_type: EventType,
    event_date: str,
    location: str,
    guest_count: int,
    total_budget: float,
    description: str,
    preferences: str,
    categories_spec: List[Dict],
    expenses_spec: List[Dict],
    tasks_spec: List[Dict],
    vendors_spec: List[Dict],
    risk_spec: Dict,
    recommendations: List[str],
    missed_requirements: List[str],
) -> Event:
    mandatory_items = [
        {"name": c["name"], "amount": c["allocated_amount"], "is_mandatory": True, "is_fixed": c["is_fixed"]}
        for c in categories_spec
        if c.get("is_mandatory")
    ]
    event = Event(
        user_id=user_id,
        name=name,
        event_type=event_type,
        planning_mode=PlanningMode.manual,
        event_date=event_date,
        location=location,
        guest_count=guest_count,
        total_budget=total_budget,
        description=description,
        preferences=preferences,
        mandatory_expenses=json.dumps(mandatory_items),
        status=EventStatus.active,
    )
    db.add(event)
    db.flush()

    category_by_name: Dict[str, BudgetCategory] = {}
    for c in categories_spec:
        cat = BudgetCategory(
            event_id=event.id,
            name=c["name"],
            allocated_amount=c["allocated_amount"],
            is_mandatory=bool(c.get("is_mandatory", False)),
            is_fixed=bool(c.get("is_fixed", False)),
            notes=c.get("notes"),
        )
        db.add(cat)
        category_by_name[c["name"]] = cat
    db.flush()

    for exp in expenses_spec:
        cat = category_by_name.get(exp.get("category_name", ""))
        db.add(
            Expense(
                event_id=event.id,
                category_id=cat.id if cat else None,
                name=exp["name"],
                estimated_cost=exp["estimated_cost"],
                actual_cost=exp.get("actual_cost"),
                is_paid=bool(exp.get("is_paid", False)),
                vendor_name=exp.get("vendor_name"),
                notes=exp.get("notes"),
            )
        )

    created_tasks: List[Task] = []
    for t in tasks_spec:
        task_obj = Task(
            event_id=event.id,
            name=t["name"],
            description=t.get("description"),
            status=t["status"],
            priority=t["priority"],
            due_date=t["due_date"],
            duration_days=t.get("duration_days", 2),
            is_milestone=bool(t.get("is_milestone", False)),
            assigned_to=t.get("assigned_to"),
        )
        db.add(task_obj)
        created_tasks.append(task_obj)
    db.flush()

    for idx, t in enumerate(tasks_spec):
        for dep_idx in t.get("depends_on", []):
            if 0 <= dep_idx < len(created_tasks):
                db.add(
                    TaskDependency(
                        task_id=created_tasks[idx].id,
                        depends_on_id=created_tasks[dep_idx].id,
                    )
                )

    for v in vendors_spec:
        db.add(
            Vendor(
                event_id=event.id,
                user_id=user_id,
                category=v["category"],
                vendor_name=v["vendor_name"],
                estimated_cost=v.get("estimated_cost"),
                booking_status=v.get("booking_status", BookingStatus.not_contacted),
                notes=v.get("notes"),
            )
        )

    plan_snapshot = {
        "theme": name,
        "description": description,
        "planning_notes": (
            "DEMO DATA seeded deterministically for evaluator walkthroughs. "
            "Figures are illustrative sample estimates, not AI-generated or verified vendor quotes."
        ),
        "is_ai_generated": False,
        "agent_workflow": {
            "verdict": "needs_revision",
            "risks": [risk_spec],
            "recommendations": recommendations,
            "missed_requirements": missed_requirements,
            "workflow_trace": [
                {
                    "agent": "System Seed",
                    "role": "Deterministic Demo Baseline",
                    "round": 1,
                    "status": "completed",
                    "summary": f"Seeded {name} demo baseline (is_ai_generated=false).",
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
            change_summary="Initial deterministic evaluator demo baseline (DEMO DATA)",
            created_by="system_seed",
        )
    )
    db.add(
        ActivityRecord(
            event_id=event.id,
            action="Demo baseline seeded",
            entity_type="event",
            entity_id=event.id,
            details=f"DEMO DATA: {name} initialized with categories, tasks, milestones, and sample vendors.",
        )
    )
    return event


def seed_evaluator_sample_event_if_empty(db: Session, user: User) -> Optional[Event]:
    """Seed 3 realistic demo events once when the shared evaluator account has no events.

    Idempotent: returns None immediately if the user is not the evaluator or already has any event.
    Never modifies or overwrites existing events or other user accounts.
    """
    if (user.email or "").strip().lower() != EVALUATOR_EMAIL:
        return None

    existing = db.query(Event.id).filter(Event.user_id == user.id).first()
    if existing:
        return None

    today = date.today()

    # Event 1: College Tech Fest (TechNova 2027)
    ev1 = _seed_single_demo_event(
        db,
        user_id=user.id,
        name="TechNova 2027",
        event_type=EventType.college_fest,
        event_date=(today + timedelta(days=45)).isoformat(),
        location="College Auditorium, Solapur",
        guest_count=500,
        total_budget=300000.0,
        description=(
            "DEMO DATA: 500-attendee inter-collegiate technical fest at College Auditorium, Solapur "
            "with hackathon tracks, keynote stage, and sponsor booths."
        ),
        preferences="DEMO DATA: Dual-screen auditorium AV, high-speed campus Wi-Fi, badge check-in desks.",
        categories_spec=[
            {"name": "Auditorium & AV Setup", "allocated_amount": 110000.0, "is_mandatory": True, "is_fixed": True, "notes": "Mandatory auditorium and stage sound allocation"},
            {"name": "Catering & Refreshments", "allocated_amount": 95000.0, "is_mandatory": False, "is_fixed": False, "notes": "Lunch boxes and tea breaks for 500 participants"},
            {"name": "Branding, Kits & Signage", "allocated_amount": 55000.0, "is_mandatory": False, "is_fixed": False, "notes": "Participant lanyards, stage backdrop, directional banners"},
            {"name": "Contingency Reserve", "allocated_amount": 40000.0, "is_mandatory": False, "is_fixed": False, "notes": "Generator backup and last-minute hardware spares"},
        ],
        expenses_spec=[
            {"category_name": "Auditorium & AV Setup", "name": "Auditorium Hall Reservation", "estimated_cost": 60000.0, "actual_cost": None, "is_paid": False, "vendor_name": "Sample Venue Checklist", "notes": "DEMO DATA: illustrative hall estimate"},
        ],
        tasks_spec=[
            {"name": "Confirm auditorium booking & power capacity", "status": TaskStatus.completed, "priority": TaskPriority.critical, "due_date": (today + timedelta(days=2)).isoformat(), "duration_days": 2, "is_milestone": True, "assigned_to": "Faculty Lead"},
            {"name": "Publish hackathon problem statements & registration form", "status": TaskStatus.in_progress, "priority": TaskPriority.high, "due_date": (today + timedelta(days=5)).isoformat(), "duration_days": 4, "is_milestone": True, "assigned_to": "Tech Team", "depends_on": [0]},
            {"name": "Shortlist catering quotes for 500 attendees", "status": TaskStatus.pending, "priority": TaskPriority.high, "due_date": (today + timedelta(days=14)).isoformat(), "duration_days": 3, "is_milestone": False, "assigned_to": "Logistics", "depends_on": [0]},
            {"name": "Print stage backdrop, badges, and directional signage", "status": TaskStatus.pending, "priority": TaskPriority.medium, "due_date": (today + timedelta(days=30)).isoformat(), "duration_days": 3, "is_milestone": False, "assigned_to": "Design Team", "depends_on": [1]},
            {"name": "Run stage AV rehearsal & registration desk dry-run", "status": TaskStatus.pending, "priority": TaskPriority.critical, "due_date": (today + timedelta(days=43)).isoformat(), "duration_days": 1, "is_milestone": True, "assigned_to": "AV Crew", "depends_on": [2, 3]},
        ],
        vendors_spec=[
            {"category": "Auditorium AV", "vendor_name": "Sample Stage & Sound Partner", "estimated_cost": 110000.0, "booking_status": BookingStatus.negotiating, "notes": "DEMO DATA: unconfirmed sample quote"},
            {"category": "Campus Catering", "vendor_name": "Sample Tiffin & Snack Caterer", "estimated_cost": 95000.0, "booking_status": BookingStatus.contacted, "notes": "DEMO DATA: awaiting 500-pack quote"},
            {"category": "Print & Signage", "vendor_name": "Sample Print Studio", "estimated_cost": 35000.0, "booking_status": BookingStatus.not_contacted, "notes": "DEMO DATA: badge and standee estimate"},
        ],
        risk_spec={
            "severity": "high",
            "category": "timeline",
            "title": "AV setup buffer",
            "description": "AV setup has no buffer before guest arrival",
            "mitigation": "Schedule stage mic and projector testing 24 hours before keynote start.",
            "source": "deterministic_seed",
        },
        recommendations=[
            "Confirm backup power generator load for 500 laptops in the auditorium.",
            "Close student registration 5 days early to lock catering counts.",
        ],
        missed_requirements=[
            "Campus Wi-Fi bandwidth allocation for 500 concurrent devices",
            "Backup extension boards and surge strips for hackathon tables",
        ],
    )

    # Event 2: Wedding Celebration (Aarav & Ananya Wedding)
    _seed_single_demo_event(
        db,
        user_id=user.id,
        name="Aarav & Ananya Wedding",
        event_type=EventType.wedding,
        event_date=(today + timedelta(days=75)).isoformat(),
        location="Pune, Maharashtra",
        guest_count=300,
        total_budget=1500000.0,
        description=(
            "DEMO DATA: 300-guest wedding celebration in Pune, Maharashtra covering venue, "
            "catering, floral mandap decoration, photography, and live entertainment."
        ),
        preferences="DEMO DATA: Warm marigold and cream floral theme, acoustic sangeet lighting, Jain meal counter.",
        categories_spec=[
            {"name": "Venue & Lawn Deposit", "allocated_amount": 500000.0, "is_mandatory": True, "is_fixed": True, "notes": "Mandatory fixed lawn and banquet hall allocation"},
            {"name": "Catering & Hospitality", "allocated_amount": 520000.0, "is_mandatory": False, "is_fixed": False, "notes": "300-guest dinner, chaat counters, and welcome beverages"},
            {"name": "Decoration & Mandap", "allocated_amount": 220000.0, "is_mandatory": False, "is_fixed": False, "notes": "Mandap florals, entrance arch, and table centerpieces"},
            {"name": "Photography & Entertainment", "allocated_amount": 180000.0, "is_mandatory": False, "is_fixed": False, "notes": "Candid photography, videography, and sangeet DJ/sound"},
            {"name": "Contingency Reserve", "allocated_amount": 80000.0, "is_mandatory": False, "is_fixed": False, "notes": "Weather canopy and last-minute guest additions"},
        ],
        expenses_spec=[
            {"category_name": "Venue & Lawn Deposit", "name": "Courtyard Venue Booking Estimate", "estimated_cost": 250000.0, "actual_cost": None, "is_paid": False, "vendor_name": "Sample Courtyard Venue", "notes": "DEMO DATA: illustrative deposit placeholder"},
        ],
        tasks_spec=[
            {"name": "Lock Pune lawn venue dates & rain-cover clause", "status": TaskStatus.completed, "priority": TaskPriority.critical, "due_date": (today + timedelta(days=3)).isoformat(), "duration_days": 3, "is_milestone": True, "assigned_to": "Family Coordinator"},
            {"name": "Compare 300-guest catering tasting menus", "status": TaskStatus.in_progress, "priority": TaskPriority.high, "due_date": (today + timedelta(days=10)).isoformat(), "duration_days": 5, "is_milestone": False, "assigned_to": "Hospitality Lead", "depends_on": [0]},
            {"name": "Finalize mandap floral moodboard & lighting plan", "status": TaskStatus.pending, "priority": TaskPriority.high, "due_date": (today + timedelta(days=25)).isoformat(), "duration_days": 4, "is_milestone": True, "assigned_to": "Decor Lead", "depends_on": [0]},
            {"name": "Confirm photography shot list & sangeet soundcheck", "status": TaskStatus.pending, "priority": TaskPriority.medium, "due_date": (today + timedelta(days=50)).isoformat(), "duration_days": 2, "is_milestone": False, "assigned_to": "Media Lead", "depends_on": [2]},
            {"name": "Distribute final vendor call sheet & seating chart", "status": TaskStatus.pending, "priority": TaskPriority.high, "due_date": (today + timedelta(days=68)).isoformat(), "duration_days": 3, "is_milestone": True, "assigned_to": "Family Coordinator", "depends_on": [1, 3]},
        ],
        vendors_spec=[
            {"category": "Venue", "vendor_name": "Sample Pune Heritage Lawn", "estimated_cost": 500000.0, "booking_status": BookingStatus.negotiating, "notes": "DEMO DATA: unconfirmed sample venue"},
            {"category": "Catering", "vendor_name": "Sample Royal Feast Caterers", "estimated_cost": 520000.0, "booking_status": BookingStatus.contacted, "notes": "DEMO DATA: sample 300-plate estimate"},
            {"category": "Decoration", "vendor_name": "Sample Marigold & Drapes", "estimated_cost": 220000.0, "booking_status": BookingStatus.not_contacted, "notes": "DEMO DATA: sample decor estimate"},
            {"category": "Photography & DJ", "vendor_name": "Sample Lens & Sound Collective", "estimated_cost": 180000.0, "booking_status": BookingStatus.not_contacted, "notes": "DEMO DATA: sample media & entertainment estimate"},
        ],
        risk_spec={
            "severity": "high",
            "category": "budget",
            "title": "Per-guest catering variance",
            "description": "Adding 30+ guests without adjusting catering allocation will breach the contingency buffer.",
            "mitigation": "Lock final RSVP headcount 14 days prior to the wedding date.",
            "source": "deterministic_seed",
        },
        recommendations=[
            "Keep the ₹5,00,000 venue deposit marked mandatory and fixed during any replanning.",
            "Schedule outdoor lighting rigging a day before the sangeet.",
        ],
        missed_requirements=[
            "Valet parking marshals for 300 guests",
            "Silent generator backup for evening mandap lighting",
        ],
    )

    # Event 3: Birthday Party (Riya's 21st Birthday)
    _seed_single_demo_event(
        db,
        user_id=user.id,
        name="Riya's 21st Birthday",
        event_type=EventType.birthday,
        event_date=(today + timedelta(days=30)).isoformat(),
        location="Solapur, Maharashtra",
        guest_count=80,
        total_budget=150000.0,
        description=(
            "DEMO DATA: 80-guest evening 21st birthday celebration in Solapur, Maharashtra "
            "with catering, custom cake, balloon/floral decor, photography, and DJ entertainment."
        ),
        preferences="DEMO DATA: Retro rooftop vibe, 3-tier chocolate-berry cake, Polaroid guestbook corner.",
        categories_spec=[
            {"name": "Venue & Catering", "allocated_amount": 75000.0, "is_mandatory": True, "is_fixed": True, "notes": "Mandatory rooftop lounge & 80-guest dinner buffet"},
            {"name": "Custom Cake & Dessert Table", "allocated_amount": 20000.0, "is_mandatory": False, "is_fixed": False, "notes": "3-tier birthday cake and cupcakes"},
            {"name": "Decoration & Photo Corner", "allocated_amount": 28000.0, "is_mandatory": False, "is_fixed": False, "notes": "Backdrop arch, fairy lights, table florals"},
            {"name": "Photography & DJ Entertainment", "allocated_amount": 27000.0, "is_mandatory": False, "is_fixed": False, "notes": "4-hour candid photographer and acoustic DJ"},
        ],
        expenses_spec=[
            {"category_name": "Custom Cake & Dessert Table", "name": "3-Tier Cake Estimate", "estimated_cost": 12000.0, "actual_cost": None, "is_paid": False, "vendor_name": "Sample Bakery Checklist", "notes": "DEMO DATA: illustrative bakery estimate"},
        ],
        tasks_spec=[
            {"name": "Confirm rooftop lounge capacity for 80 guests", "status": TaskStatus.completed, "priority": TaskPriority.critical, "due_date": (today + timedelta(days=2)).isoformat(), "duration_days": 2, "is_milestone": True, "assigned_to": "Host"},
            {"name": "Order custom 3-tier cake & confirm flavor tasting", "status": TaskStatus.in_progress, "priority": TaskPriority.high, "due_date": (today + timedelta(days=6)).isoformat(), "duration_days": 2, "is_milestone": False, "assigned_to": "Host", "depends_on": [0]},
            {"name": "Finalize backdrop decor & photo corner props", "status": TaskStatus.pending, "priority": TaskPriority.medium, "due_date": (today + timedelta(days=15)).isoformat(), "duration_days": 3, "is_milestone": True, "assigned_to": "Decor Friend", "depends_on": [0]},
            {"name": "Share song playlist with DJ & confirm photographer arrival", "status": TaskStatus.pending, "priority": TaskPriority.medium, "due_date": (today + timedelta(days=25)).isoformat(), "duration_days": 2, "is_milestone": True, "assigned_to": "Host", "depends_on": [2]},
        ],
        vendors_spec=[
            {"category": "Catering & Venue", "vendor_name": "Sample Terrace Lounge", "estimated_cost": 75000.0, "booking_status": BookingStatus.negotiating, "notes": "DEMO DATA: sample 80-guest package"},
            {"category": "Cake", "vendor_name": "Sample Artisan Bakehouse", "estimated_cost": 20000.0, "booking_status": BookingStatus.contacted, "notes": "DEMO DATA: sample cake estimate"},
            {"category": "Photography & DJ", "vendor_name": "Sample Party Crew", "estimated_cost": 27000.0, "booking_status": BookingStatus.not_contacted, "notes": "DEMO DATA: sample evening slot"},
        ],
        risk_spec={
            "severity": "medium",
            "category": "vendors",
            "title": "Cake delivery timing",
            "description": "Custom 3-tier cake requires chilled transport 2 hours before guest arrival.",
            "mitigation": "Confirm cold-storage space at the venue before cake delivery.",
            "source": "deterministic_seed",
        },
        recommendations=[
            "Keep photography and DJ setup 90 minutes before the 7 PM start.",
        ],
        missed_requirements=[
            "Refrigerated storage for custom cake prior to cutting",
        ],
    )

    db.commit()
    db.refresh(ev1)
    return ev1
