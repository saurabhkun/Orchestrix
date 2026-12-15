"""Event-Day Assistant API router."""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.auth import get_current_user, get_user_event_or_404
from app.database import get_db
from app.models.event_day import EmergencyPlanItem, EventNotification, RunOfShowItem
from app.models.user import User
from app.schemas.event_day import (
    AssistantRequest,
    AssistantResponse,
    CommandCenterResponse,
    EmergencyPlanCreate,
    EmergencyPlanResponse,
    EmergencyPlanUpdate,
    EventNotificationOut,
    RunOfShowCreate,
    RunOfShowResponse,
    RunOfShowUpdate,
)
from app.services.event_day_service import (
    ask_event_day_assistant,
    build_command_center,
    detect_schedule_conflicts,
    seed_default_emergency_items,
)

router = APIRouter(prefix="/events/{event_id}/event-day", tags=["event-day"])


@router.get("/command-center", response_model=CommandCenterResponse)
def get_command_center(
    event_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = get_user_event_or_404(db, event_id, current_user.id)
    return build_command_center(db, event)


@router.post("/schedule", status_code=status.HTTP_201_CREATED, response_model=RunOfShowResponse)
def create_schedule_item(
    event_id: str,
    payload: RunOfShowCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_user_event_or_404(db, event_id, current_user.id)
    if payload.depends_on_item_id:
        dep = (
            db.query(RunOfShowItem)
            .filter(RunOfShowItem.id == payload.depends_on_item_id, RunOfShowItem.event_id == event_id)
            .first()
        )
        if not dep:
            raise HTTPException(status_code=400, detail="Prerequisite schedule item not found in this event.")

    item = RunOfShowItem(
        event_id=event_id,
        task_id=payload.task_id,
        title=payload.title,
        start_time=payload.start_time,
        end_time=payload.end_time,
        responsible_person=payload.responsible_person,
        status=payload.status.value,
        depends_on_item_id=payload.depends_on_item_id,
        notes=payload.notes,
    )
    db.add(item)
    db.commit()
    db.refresh(item)

    all_items = db.query(RunOfShowItem).filter(RunOfShowItem.event_id == event_id).all()
    _, reasons_by_item = detect_schedule_conflicts(all_items)
    reasons = reasons_by_item.get(item.id) or []
    return {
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
    }


@router.put("/schedule/{item_id}", response_model=RunOfShowResponse)
def update_schedule_item(
    event_id: str,
    item_id: str,
    payload: RunOfShowUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_user_event_or_404(db, event_id, current_user.id)
    item = (
        db.query(RunOfShowItem)
        .filter(RunOfShowItem.id == item_id, RunOfShowItem.event_id == event_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Schedule item not found")

    updates = payload.model_dump(exclude_unset=True)
    new_start = updates.get("start_time", item.start_time)
    new_end = updates.get("end_time", item.end_time)
    if new_end <= new_start:
        raise HTTPException(status_code=400, detail="End time must be later than start time.")

    if updates.get("depends_on_item_id"):
        if updates["depends_on_item_id"] == item_id:
            raise HTTPException(status_code=400, detail="A schedule item cannot depend on itself.")
        dep = (
            db.query(RunOfShowItem)
            .filter(RunOfShowItem.id == updates["depends_on_item_id"], RunOfShowItem.event_id == event_id)
            .first()
        )
        if not dep:
            raise HTTPException(status_code=400, detail="Prerequisite schedule item not found in this event.")

    for key, val in updates.items():
        if key == "status" and hasattr(val, "value"):
            setattr(item, key, val.value)
        else:
            setattr(item, key, val)

    db.commit()
    db.refresh(item)

    all_items = db.query(RunOfShowItem).filter(RunOfShowItem.event_id == event_id).all()
    _, reasons_by_item = detect_schedule_conflicts(all_items)
    reasons = reasons_by_item.get(item.id) or []
    return {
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
    }


@router.delete("/schedule/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_schedule_item(
    event_id: str,
    item_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_user_event_or_404(db, event_id, current_user.id)
    item = (
        db.query(RunOfShowItem)
        .filter(RunOfShowItem.id == item_id, RunOfShowItem.event_id == event_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Schedule item not found")
    db.delete(item)
    db.commit()


@router.post("/notifications/{notif_id}/read", response_model=EventNotificationOut)
def mark_notification_read(
    event_id: str,
    notif_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_user_event_or_404(db, event_id, current_user.id)
    notif = (
        db.query(EventNotification)
        .filter(EventNotification.id == notif_id, EventNotification.event_id == event_id)
        .first()
    )
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return notif


@router.post("/notifications/read-all")
def mark_all_notifications_read(
    event_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_user_event_or_404(db, event_id, current_user.id)
    db.query(EventNotification).filter(
        EventNotification.event_id == event_id,
        EventNotification.is_read.is_(False),
    ).update({"is_read": True}, synchronize_session=False)
    db.commit()
    return {"ok": True}


@router.post("/emergency", status_code=status.HTTP_201_CREATED, response_model=EmergencyPlanResponse)
def create_emergency_item(
    event_id: str,
    payload: EmergencyPlanCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_user_event_or_404(db, event_id, current_user.id)
    item = EmergencyPlanItem(
        event_id=event_id,
        category=payload.category.value,
        title=payload.title,
        contact_name=payload.contact_name,
        contact_phone=payload.contact_phone,
        action_plan=payload.action_plan,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.put("/emergency/{item_id}", response_model=EmergencyPlanResponse)
def update_emergency_item(
    event_id: str,
    item_id: str,
    payload: EmergencyPlanUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_user_event_or_404(db, event_id, current_user.id)
    item = (
        db.query(EmergencyPlanItem)
        .filter(EmergencyPlanItem.id == item_id, EmergencyPlanItem.event_id == event_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Emergency plan item not found")
    for key, val in payload.model_dump(exclude_unset=True).items():
        if key == "category" and hasattr(val, "value"):
            setattr(item, key, val.value)
        else:
            setattr(item, key, val)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/emergency/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_emergency_item(
    event_id: str,
    item_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_user_event_or_404(db, event_id, current_user.id)
    item = (
        db.query(EmergencyPlanItem)
        .filter(EmergencyPlanItem.id == item_id, EmergencyPlanItem.event_id == event_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Emergency plan item not found")
    db.delete(item)
    db.commit()


@router.post("/emergency/seed-defaults", response_model=list[EmergencyPlanResponse])
def seed_emergency_defaults(
    event_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = get_user_event_or_404(db, event_id, current_user.id)
    return seed_default_emergency_items(db, event)


@router.post("/assistant", response_model=AssistantResponse)
def event_day_assistant(
    event_id: str,
    payload: AssistantRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = get_user_event_or_404(db, event_id, current_user.id)
    return ask_event_day_assistant(db, event, payload.question)
