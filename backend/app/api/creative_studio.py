"""Creative Studio API router."""
import json
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.auth import get_current_user, get_user_event_or_404
from app.database import get_db
from app.models.creative_studio import CreativeDesign
from app.models.user import User
from app.schemas.creative_studio import (
    CreativeDesignCreate,
    CreativeDesignResponse,
    CreativeDesignUpdate,
    CreativeGenerateRequest,
    CreativeGenerateResponse,
    VisualPreviewRequest,
    VisualPreviewResponse,
)
from app.services.creative_studio_service import (
    VisualPreviewError,
    generate_creative_concept,
    generate_visual_preview,
)
from app.services.places_service import PlacesServiceError, SlidingWindowRateLimiter

router = APIRouter(prefix="/creative", tags=["creative-studio"])

_visual_limiter = SlidingWindowRateLimiter(max_requests=5, window_seconds=900.0)


def _serialize_design(row: CreativeDesign) -> Dict:
    try:
        content = json.loads(row.content_json)
    except ValueError:
        content = {}
    return {
        "id": row.id,
        "user_id": row.user_id,
        "event_id": row.event_id,
        "design_type": row.design_type,
        "title": row.title,
        "event_type": row.event_type,
        "budget_tier": row.budget_tier,
        "target_budget": row.target_budget,
        "content": content,
        "image_data_url": row.image_data_url,
        "used_ai": row.used_ai,
        "created_at": row.created_at,
        "updated_at": row.updated_at,
    }


@router.post("/generate", response_model=CreativeGenerateResponse)
def generate_concept(
    payload: CreativeGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    event = None
    if payload.event_id:
        event = get_user_event_or_404(db, payload.event_id, current_user.id)
        # Event facts are canonical when the user selected an event. Keep the
        # request's creative preferences and design type, but do not let stale
        # or edited browser fields change the event's identity or logistics.
        event_preferences = (event.preferences or "").strip()
        creative_preferences = (payload.preferences or "").strip()
        combined_preferences = "\n".join(
            part for part in (event_preferences, creative_preferences) if part
        )
        payload = payload.model_copy(
            update={
                "event_name": event.name,
                "event_type": event.event_type.value,
                "location": event.location,
                "event_date": event.event_date,
                "target_budget": float(event.total_budget),
                "audience": f"{event.guest_count} guests",
                "preferences": combined_preferences or None,
            }
        )
    return generate_creative_concept(payload, event=event)


@router.post("/visual-preview", response_model=VisualPreviewResponse)
def generate_ai_visual_preview(
    payload: VisualPreviewRequest,
    current_user: User = Depends(get_current_user),
):
    from app.config import settings

    if not settings.has_gemini_api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI visual image generation requires GEMINI_API_KEY on the server. "
            "You can still download custom invitations and posters directly below.",
        )

    try:
        _visual_limiter.check_and_record(str(current_user.id))
    except PlacesServiceError:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Image generation limit reached (5 every 15 minutes). Please retry later.",
        ) from None

    try:
        return generate_visual_preview(payload.prompt, payload.design_type)
    except VisualPreviewError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from None


@router.get("/designs", response_model=List[CreativeDesignResponse])
def list_designs(
    event_id: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(CreativeDesign).filter(CreativeDesign.user_id == current_user.id)
    if event_id:
        get_user_event_or_404(db, event_id, current_user.id)
        q = q.filter(CreativeDesign.event_id == event_id)
    rows = q.order_by(CreativeDesign.created_at.desc()).all()
    return [_serialize_design(r) for r in rows]


@router.post("/designs", status_code=status.HTTP_201_CREATED, response_model=CreativeDesignResponse)
def save_design(
    payload: CreativeDesignCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.event_id:
        get_user_event_or_404(db, payload.event_id, current_user.id)

    row = CreativeDesign(
        user_id=current_user.id,
        event_id=payload.event_id,
        design_type=payload.design_type.value,
        title=payload.title,
        event_type=payload.event_type,
        budget_tier=payload.budget_tier.value,
        target_budget=payload.target_budget,
        content_json=json.dumps(payload.content, ensure_ascii=False),
        image_data_url=payload.image_data_url,
        used_ai=payload.used_ai,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _serialize_design(row)


@router.put("/designs/{design_id}", response_model=CreativeDesignResponse)
def update_design(
    design_id: str,
    payload: CreativeDesignUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(CreativeDesign)
        .filter(CreativeDesign.id == design_id, CreativeDesign.user_id == current_user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Design not found")

    updates = payload.model_dump(exclude_unset=True)
    if "event_id" in updates and updates["event_id"]:
        get_user_event_or_404(db, updates["event_id"], current_user.id)

    if "event_id" in updates:
        row.event_id = updates["event_id"]
    if "title" in updates and updates["title"]:
        row.title = updates["title"].strip()
    if "budget_tier" in updates and updates["budget_tier"]:
        row.budget_tier = updates["budget_tier"].value if hasattr(updates["budget_tier"], "value") else str(updates["budget_tier"])
    if "target_budget" in updates:
        row.target_budget = updates["target_budget"]
    if "content" in updates and updates["content"] is not None:
        row.content_json = json.dumps(updates["content"], ensure_ascii=False)
    if "image_data_url" in updates:
        row.image_data_url = updates["image_data_url"]

    db.commit()
    db.refresh(row)
    return _serialize_design(row)


@router.delete("/designs/{design_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_design(
    design_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(CreativeDesign)
        .filter(CreativeDesign.id == design_id, CreativeDesign.user_id == current_user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Design not found")
    db.delete(row)
    db.commit()
