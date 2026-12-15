"""Event-Day Assistant business logic (Command Center, Conflicts, Notifications, Emergency, AI Assistant)."""
from __future__ import annotations

from datetime import date, datetime
import json
import logging
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.budget import BudgetCategory, Expense
from app.models.event import Event
from app.models.event_day import EmergencyPlanItem, EventNotification, RunOfShowItem
from app.models.task import Task, TaskStatus
from app.models.vendor import Vendor
from app.services.groq_service import groq_service
from app.services.places_service import hydrate_places_map

logger = logging.getLogger(__name__)


def _parse_iso_date(raw: Optional[str]) -> Optional[date]:
    if not raw:
        return None
    try:
        return datetime.fromisoformat(raw[:10]).date()
    except ValueError:
        return None


def compute_countdown(event_date_str: str, today: Optional[date] = None) -> Dict[str, Any]:
    ref_today = today or date.today()
    ev_date = _parse_iso_date(event_date_str)
    if ev_date is None:
        return {"event_date": event_date_str, "days_remaining": 0, "phase_label": "Upcoming"}

    delta = (ev_date - ref_today).days
    if delta == 0:
        phase = "Event Day"
    elif delta > 0:
        phase = "Upcoming"
    else:
        phase = "Post-Event"
    return {"event_date": ev_date.isoformat(), "days_remaining": delta, "phase_label": phase}


def detect_schedule_conflicts(items: List[RunOfShowItem]) -> Tuple[List[Dict[str, Any]], Dict[str, List[str]]]:
    """Detect overlapping time slots and prerequisite dependency order violations."""
    sorted_items = sorted(items, key=lambda it: (it.start_time, it.end_time, it.title.lower()))
    by_id = {it.id: it for it in sorted_items}
    conflicts: List[Dict[str, Any]] = []
    reasons_by_item: Dict[str, List[str]] = {it.id: [] for it in sorted_items}

    # 1. Overlapping windows between active/pending items
    for i in range(len(sorted_items)):
        curr = sorted_items[i]
        for j in range(i + 1, len(sorted_items)):
            nxt = sorted_items[j]
            if nxt.start_time >= curr.end_time:
                break
            msg = f"'{curr.title}' ({curr.start_time}-{curr.end_time}) overlaps with '{nxt.title}' ({nxt.start_time}-{nxt.end_time})."
            conflicts.append({
                "item_id": curr.id,
                "related_item_id": nxt.id,
                "kind": "overlap",
                "message": msg,
            })
            reasons_by_item[curr.id].append(f"Overlaps with {nxt.title} ({nxt.start_time}-{nxt.end_time})")
            reasons_by_item[nxt.id].append(f"Overlaps with {curr.title} ({curr.start_time}-{curr.end_time})")

    # 2. Dependency order checks
    for item in sorted_items:
        if item.depends_on_item_id and item.depends_on_item_id in by_id:
            dep = by_id[item.depends_on_item_id]
            if item.start_time < dep.end_time:
                msg = f"'{item.title}' starts at {item.start_time} before prerequisite '{dep.title}' ends at {dep.end_time}."
                conflicts.append({
                    "item_id": item.id,
                    "related_item_id": dep.id,
                    "kind": "dependency_order",
                    "message": msg,
                })
                reasons_by_item[item.id].append(f"Starts before prerequisite '{dep.title}' ends ({dep.end_time})")

    return conflicts, reasons_by_item


def _build_vendor_contacts(db: Session, event_id: str) -> List[Dict[str, Any]]:
    vendors = (
        db.query(Vendor)
        .filter(Vendor.event_id == event_id)
        .order_by(Vendor.category, Vendor.created_at)
        .all()
    )
    place_ids = [v.google_place_id for v in vendors if v.google_place_id]
    hydrated = hydrate_places_map(place_ids) if place_ids else {}

    contacts: List[Dict[str, Any]] = []
    for v in vendors:
        booking_val = v.booking_status.value if hasattr(v.booking_status, "value") else str(v.booking_status)
        if v.google_place_id:
            details = (hydrated.get(v.google_place_id) or {}).get("details") or {}
            contacts.append({
                "id": v.id,
                "name": details.get("business_name") or f"Google Place ({v.google_place_id})",
                "category": v.category,
                "booking_status": booking_val,
                "contact_name": None,
                "contact_phone": details.get("national_phone") or details.get("international_phone"),
                "contact_email": None,
                "website_uri": details.get("website_uri"),
                "google_maps_uri": details.get("google_maps_uri"),
            })
        else:
            contacts.append({
                "id": v.id,
                "name": v.vendor_name or v.category,
                "category": v.category,
                "booking_status": booking_val,
                "contact_name": v.contact_name,
                "contact_phone": v.contact_phone,
                "contact_email": v.contact_email,
                "website_uri": None,
                "google_maps_uri": None,
            })
    return contacts


def sync_event_notifications(
    db: Session,
    event: Event,
    tasks: List[Task],
    schedule_items: List[RunOfShowItem],
    conflicts: List[Dict[str, Any]],
    today: Optional[date] = None,
) -> List[EventNotification]:
    """Generate idempotent in-app notifications for overdue tasks, conflicts, and event-day schedule reminders."""
    ref_today = today or date.today()
    existing_keys = {
        row[0]
        for row in db.query(EventNotification.source_key)
        .filter(EventNotification.event_id == event.id, EventNotification.source_key.isnot(None))
        .all()
    }

    created_any = False

    # 1. Overdue or blocked tasks
    for t in tasks:
        status_val = t.status.value if hasattr(t.status, "value") else str(t.status)
        prio_val = t.priority.value if hasattr(t.priority, "value") else str(t.priority)
        due_dt = _parse_iso_date(t.due_date)
        is_past_due = due_dt is not None and due_dt < ref_today and status_val != TaskStatus.completed.value
        if status_val in (TaskStatus.overdue.value, TaskStatus.blocked.value) or is_past_due:
            s_key = f"overdue_task:{t.id}"
            if s_key not in existing_keys:
                severity = "critical" if prio_val in ("high", "critical") else "warning"
                db.add(EventNotification(
                    event_id=event.id,
                    channel="in_app",
                    category="overdue_task",
                    severity=severity,
                    title=f"Attention needed: {t.name}",
                    message=f"Task status is '{status_val}' (due {t.due_date or 'unscheduled'}).",
                    source_key=s_key,
                ))
                existing_keys.add(s_key)
                created_any = True

    # 2. Schedule conflicts
    for c in conflicts:
        s_key = f"conflict:{c['kind']}:{c['item_id']}:{c.get('related_item_id') or ''}"
        if s_key not in existing_keys:
            db.add(EventNotification(
                event_id=event.id,
                channel="in_app",
                category="schedule_conflict",
                severity="warning",
                title="Run-of-Show conflict detected",
                message=c["message"],
                source_key=s_key,
            ))
            existing_keys.add(s_key)
            created_any = True

    # 3. Event-day upcoming reminders
    ev_date = _parse_iso_date(event.event_date)
    if ev_date == ref_today:
        for item in schedule_items:
            if item.status in ("pending", "delayed"):
                s_key = f"schedule_today:{item.id}:{item.start_time}"
                if s_key not in existing_keys:
                    db.add(EventNotification(
                        event_id=event.id,
                        channel="in_app",
                        category="schedule_reminder",
                        severity="warning" if item.status == "delayed" else "info",
                        title=f"Today at {item.start_time}: {item.title}",
                        message=f"Assigned to {item.responsible_person or 'Unassigned'} ({item.status}).",
                        source_key=s_key,
                    ))
                    existing_keys.add(s_key)
                    created_any = True

    if created_any:
        db.commit()

    return (
        db.query(EventNotification)
        .filter(EventNotification.event_id == event.id)
        .order_by(EventNotification.is_read.asc(), EventNotification.created_at.desc())
        .limit(40)
        .all()
    )


def seed_default_emergency_items(db: Session, event: Event) -> List[EmergencyPlanItem]:
    """Populate practical starter emergency procedures without duplicating existing categories."""
    existing_categories = {
        row[0]
        for row in db.query(EmergencyPlanItem.category)
        .filter(EmergencyPlanItem.event_id == event.id)
        .all()
    }
    defaults = [
        (
            "power_av",
            "Power & AV Disruption Plan",
            "Venue Technical Lead",
            None,
            f"1. Confirm generator/UPS changeover time at {event.location}.\n"
            "2. Keep wired handheld mic and battery speaker ready for speeches.\n"
            "3. Pre-download ceremony/presentation media offline on a backup laptop.",
        ),
        (
            "weather",
            "Weather Contingency Plan",
            "Venue Operations Lead",
            None,
            "1. Monitor 6-hour forecast window before guest arrival.\n"
            "2. Prepare indoor hall / tent sidewall relocation trigger 2 hours prior.\n"
            "3. Protect electrical cabling and sound consoles above ground level.",
        ),
        (
            "escalation",
            "Escalation & Incident Chain",
            "Event Coordinator",
            None,
            "Tier 1 (0-10 min delay): Floor lead resolves with vendor POC.\n"
            "Tier 2 (10-20 min delay): Event lead reallocates Run-of-Show buffer.\n"
            "Tier 3 (safety/cancellation): Switch to backup vendor contact & announce guest update.",
        ),
    ]
    added = False
    for cat, title, contact_name, contact_phone, action_plan in defaults:
        if cat not in existing_categories:
            db.add(EmergencyPlanItem(
                event_id=event.id,
                category=cat,
                title=title,
                contact_name=contact_name,
                contact_phone=contact_phone,
                action_plan=action_plan,
            ))
            added = True
    if added:
        db.commit()

    return (
        db.query(EmergencyPlanItem)
        .filter(EmergencyPlanItem.event_id == event.id)
        .order_by(EmergencyPlanItem.category, EmergencyPlanItem.created_at)
        .all()
    )


def build_command_center(db: Session, event: Event, today: Optional[date] = None) -> Dict[str, Any]:
    ref_today = today or date.today()
    countdown = compute_countdown(event.event_date, today=ref_today)

    # Budget overview
    categories = db.query(BudgetCategory).filter(BudgetCategory.event_id == event.id).all()
    expenses = db.query(Expense).filter(Expense.event_id == event.id).all()
    total_allocated = sum(float(c.allocated_amount or 0) for c in categories)
    total_spent = sum(float(e.amount or 0) for e in expenses)
    total_budget = float(event.total_budget or 0)
    remaining_budget = total_budget - total_spent

    # Tasks stats
    tasks = db.query(Task).filter(Task.event_id == event.id).all()
    pending_count = 0
    in_progress_count = 0
    completed_count = 0
    delayed_count = 0
    for t in tasks:
        st = t.status.value if hasattr(t.status, "value") else str(t.status)
        due_dt = _parse_iso_date(t.due_date)
        past_due = due_dt is not None and due_dt < ref_today and st != TaskStatus.completed.value
        if st == TaskStatus.completed.value:
            completed_count += 1
        elif st in (TaskStatus.overdue.value, TaskStatus.blocked.value) or past_due:
            delayed_count += 1
        elif st == TaskStatus.in_progress.value:
            in_progress_count += 1
        else:
            pending_count += 1

    # Schedule & conflicts
    raw_schedule = (
        db.query(RunOfShowItem)
        .filter(RunOfShowItem.event_id == event.id)
        .order_by(RunOfShowItem.start_time, RunOfShowItem.end_time)
        .all()
    )
    conflicts, reasons_by_item = detect_schedule_conflicts(raw_schedule)
    schedule_out = []
    for item in raw_schedule:
        reasons = reasons_by_item.get(item.id) or []
        schedule_out.append({
            "id": item.id,
            "event_id": item.event_id,
            "task_id": item.task_id,
            "title": item.title,
            "start_time": item.start_time,
            "end_time": item.end_time,
            "responsible_person": item.responsible_person,
            "status": item.status,
            "depends_on_item_id": item.depends_on_item_id,
            "notes": item.notes,
            "has_conflict": len(reasons) > 0,
            "conflict_reason": "; ".join(reasons) if reasons else None,
        })

    vendor_contacts = _build_vendor_contacts(db, event.id)
    notifications = sync_event_notifications(db, event, tasks, raw_schedule, conflicts, today=ref_today)
    emergency_items = (
        db.query(EmergencyPlanItem)
        .filter(EmergencyPlanItem.event_id == event.id)
        .order_by(EmergencyPlanItem.category, EmergencyPlanItem.created_at)
        .all()
    )

    ev_type = event.event_type.value if hasattr(event.event_type, "value") else str(event.event_type)
    ev_status = event.status.value if hasattr(event.status, "value") else str(event.status)

    return {
        "event_id": event.id,
        "event_name": event.name,
        "event_type": ev_type,
        "event_status": ev_status,
        "location": event.location,
        "guest_count": event.guest_count,
        "countdown": countdown,
        "budget": {
            "total_budget": total_budget,
            "total_allocated": total_allocated,
            "total_spent": total_spent,
            "remaining_budget": remaining_budget,
            "is_over_budget": remaining_budget < 0,
        },
        "task_stats": {
            "total": len(tasks),
            "pending": pending_count,
            "in_progress": in_progress_count,
            "completed": completed_count,
            "overdue_or_delayed": delayed_count,
        },
        "schedule": schedule_out,
        "conflicts": conflicts,
        "vendor_contacts": vendor_contacts,
        "notifications": notifications,
        "emergency_items": emergency_items,
    }


def _fallback_event_day_answer(question: str, context: Dict[str, Any]) -> Dict[str, Any]:
    lower = question.lower()
    actions: List[str] = []
    facts: List[str] = [
        f"Remaining budget: INR {context['budget']['remaining_budget']:,.0f} of INR {context['budget']['total_budget']:,.0f}",
        f"Tasks pending/delayed: {context['task_stats']['pending']} pending, {context['task_stats']['overdue_or_delayed']} overdue/delayed",
    ]
    if context["conflicts"]:
        facts.append(f"Schedule conflicts detected: {len(context['conflicts'])}")

    if any(k in lower for k in ("vendor", "caterer", "decorator", "photographer", "cancel", "backup")):
        backup_items = [e for e in context["emergency_items"] if e["category"] == "backup_vendor"]
        if backup_items:
            names = ", ".join(b["title"] for b in backup_items[:3])
            actions.append(f"Contact your recorded backup vendor entries: {names}.")
        else:
            actions.append("Use the Vendor Discovery tool (Vendors page) with live Google Places lookup to shortlist nearby replacements, and confirm availability directly by phone.")
        actions.append("Freeze non-essential spend to protect remaining contingency funds before booking a replacement.")
        answer = (
            f"For vendor disruptions at {context['event_name']}, protect your INR {context['budget']['remaining_budget']:,.0f} remaining budget "
            "and check your recorded backup vendor contacts first. Orchestrix cannot verify real-time vendor availability—call directly to confirm."
        )
    elif "delay" in lower or "late" in lower or "schedule" in lower or "conflict" in lower:
        delayed = [s for s in context["schedule"] if s["status"] == "delayed"]
        if delayed:
            facts.append(f"Delayed slots: {', '.join(s['title'] for s in delayed[:3])}")
        actions.append("Shift non-critical Run-of-Show buffer slots forward and notify the responsible leads on affected items.")
        if context["conflicts"]:
            actions.append(f"Resolve the {len(context['conflicts'])} active schedule conflict(s) flagged in the Run-of-Show tab.")
        answer = (
            f"You currently have {len(context['schedule'])} Run-of-Show slot(s) and {len(context['conflicts'])} conflict(s). "
            "Adjust overlapping start/end times in Hourly Run-of-Show while keeping prerequisite milestones intact."
        )
    elif "power" in lower or "av" in lower or "rain" in lower or "weather" in lower:
        actions.append("Follow the matching contingency card in your Emergency Plan tab and assign a single floor lead to execute.")
        actions.append("Send an announcement to guests/vendors if the timeline shifts by more than 15 minutes.")
        answer = (
            f"Review your Emergency Plan procedures for {context['location']} and assign one technical or venue lead to execute the contingency checklist immediately."
        )
    else:
        actions.append("Focus first on any overdue/delayed tasks and active Run-of-Show conflicts.")
        actions.append("Keep vendor contact numbers open in Command Center for rapid escalation.")
        answer = (
            f"{context['event_name']} ({context['countdown']['phase_label']}) has {context['task_stats']['overdue_or_delayed']} delayed/overdue task(s) "
            f"and INR {context['budget']['remaining_budget']:,.0f} remaining budget."
        )

    return {
        "answer": answer,
        "recommended_actions": actions,
        "referenced_facts": facts,
        "used_ai": False,
        "fallback_reason": "Groq AI unavailable; deterministic event-day guidance used.",
        "caution_notice": "Guidance is based strictly on your saved event data; verify vendor availability and prices directly.",
    }


def ask_event_day_assistant(db: Session, event: Event, question: str) -> Dict[str, Any]:
    """Answer an event-day operational question using real event data and Groq (with safe deterministic fallback)."""
    center = build_command_center(db, event)
    compact_context = {
        "event_name": center["event_name"],
        "event_type": center["event_type"],
        "location": center["location"],
        "guest_count": center["guest_count"],
        "countdown": center["countdown"],
        "budget": center["budget"],
        "task_stats": center["task_stats"],
        "schedule": [
            {
                "title": s["title"],
                "time": f"{s['start_time']}-{s['end_time']}",
                "owner": s["responsible_person"],
                "status": s["status"],
                "conflict": s["conflict_reason"],
            }
            for s in center["schedule"][:15]
        ],
        "conflicts": [c["message"] for c in center["conflicts"][:10]],
        "vendor_contacts": [
            {
                "name": v["name"],
                "category": v["category"],
                "status": v["booking_status"],
                "phone_available": bool(v["contact_phone"]),
            }
            for v in center["vendor_contacts"][:15]
        ],
        "emergency_items": [
            {"category": e.category, "title": e.title, "contact": e.contact_name}
            for e in center["emergency_items"][:10]
        ],
    }

    if not groq_service.is_available:
        return _fallback_event_day_answer(question, {
            **center,
            "emergency_items": [{"category": e.category, "title": e.title} for e in center["emergency_items"]],
        })

    system_msg = (
        "You are Orchestrix Event-Day Operations Assistant. "
        "Help the event organizer solve live event-day operational issues using ONLY the provided actual event data. "
        "Never invent vendor availability, unconfirmed quotes, fake phone numbers, or fake bookings. "
        "Be concise, practical, and prioritize attendee safety, budget ceiling protection, and schedule dependencies. "
        "Respond ONLY with valid JSON matching: "
        '{"answer": "string", "recommended_actions": ["string"], "referenced_facts": ["string"]}.'
    )
    user_msg = (
        f"Organizer question: {question}\n\n"
        f"Actual Event Context:\n{json.dumps(compact_context, ensure_ascii=False)}"
    )

    try:
        raw = groq_service.chat_json(
            [{"role": "system", "content": system_msg}, {"role": "user", "content": user_msg}],
            label="event_day_assistant",
        )
        answer = str(raw.get("answer") or "").strip()
        actions = [str(a).strip() for a in (raw.get("recommended_actions") or []) if str(a).strip()]
        facts = [str(f).strip() for f in (raw.get("referenced_facts") or []) if str(f).strip()]
        if not answer:
            raise ValueError("Empty answer from Groq")
        return {
            "answer": answer,
            "recommended_actions": actions[:6],
            "referenced_facts": facts[:6],
            "used_ai": True,
            "fallback_reason": None,
            "caution_notice": "Verify vendor availability and timing directly by phone before confirming changes.",
        }
    except Exception as exc:
        logger.warning("Event-day assistant Groq failed (%s); using deterministic fallback.", type(exc).__name__)
        fallback = _fallback_event_day_answer(question, {
            **center,
            "emergency_items": [{"category": e.category, "title": e.title} for e in center["emergency_items"]],
        })
        fallback["fallback_reason"] = f"Live Groq AI unavailable ({type(exc).__name__}); deterministic guidance used."
        return fallback
