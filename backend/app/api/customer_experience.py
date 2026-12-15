"""Customer Experience API router (Gallery, Before/After, Reviews, Stories, Support, Moderation)."""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.config import settings
from app.core.auth import get_current_user, get_user_event_or_404, require_admin
from app.database import get_db
from app.models.customer_experience import (
    CustomerReview,
    GalleryItem,
    SuccessStory,
    SupportRequest,
)
from app.models.user import User
from app.models.vendor import Vendor
from app.schemas.customer_experience import (
    FaqItem,
    GalleryCreate,
    GalleryResponse,
    ModerationDecision,
    ReviewCreate,
    ReviewReportRequest,
    ReviewResponse,
    SuccessStoryCreate,
    SuccessStoryResponse,
    SupportRequestCreate,
    SupportRequestResponse,
    SupportStatusUpdate,
)

router = APIRouter(prefix="/community", tags=["customer-experience"])

_FAQS = [
    FaqItem(
        id="faq-agents",
        category="Planning",
        question="How do Mastermind, Workhorse, and Devil's Advocate work together?",
        answer="Mastermind defines event pillars and overlooked requirements, Workhorse allocates budgets, tasks, and dependencies, and Devil's Advocate audits risks before PlanForge validates feasibility.",
    ),
    FaqItem(
        id="faq-vendors",
        category="Vendors",
        question="Does Orchestrix verify live vendor pricing or availability?",
        answer="No. Business listings come from Google Places, and phone/website details are fetched lazily when available. Always confirm quotes and availability directly with the vendor.",
    ),
    FaqItem(
        id="faq-reviews",
        category="Trust",
        question="How does the Verified Customer badge work?",
        answer="A review receives the Verified Event badge only when the signed-in user links an actual event owned by their account in Orchestrix.",
    ),
    FaqItem(
        id="faq-event-day",
        category="Event Day",
        question="Can I adjust schedules and tasks on the day of the event?",
        answer="Yes. Use Event-Day Assistant for hourly Run-of-Show updates, conflict detection, overdue task checks, and emergency contingency plans.",
    ),
]


def _author_map(db: Session, user_ids: List[str]) -> dict[str, str]:
    clean_ids = list({uid for uid in user_ids if uid})
    if not clean_ids:
        return {}
    users = db.query(User.id, User.name).filter(User.id.in_(clean_ids)).all()
    return {uid: name for uid, name in users}


# ─── Public / Authenticated Read & Submission Endpoints ──────────────────────

@router.get("/faqs", response_model=List[FaqItem])
def list_faqs():
    return _FAQS


@router.get("/gallery", response_model=List[GalleryResponse])
def list_gallery(
    event_type: Optional[str] = Query(default=None),
    before_after: Optional[bool] = Query(default=None),
    q: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    is_admin = settings.is_admin_email(current_user.email)
    query = db.query(GalleryItem)
    if not is_admin:
        query = query.filter(
            or_(GalleryItem.moderation_status == "approved", GalleryItem.user_id == current_user.id)
        )
    if event_type and event_type != "all":
        query = query.filter(GalleryItem.event_type == event_type)
    if before_after is not None:
        query = query.filter(GalleryItem.is_before_after.is_(before_after))
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(
            or_(
                GalleryItem.title.ilike(like),
                GalleryItem.description.ilike(like),
                GalleryItem.decor_style.ilike(like),
            )
        )
    rows = query.order_by(GalleryItem.created_at.desc()).all()
    authors = _author_map(db, [r.user_id for r in rows])
    return [
        GalleryResponse(
            **{
                **{k: getattr(r, k) for k in GalleryResponse.model_fields if hasattr(r, k)},
                "author_name": authors.get(r.user_id, "Organizer"),
            }
        )
        for r in rows
    ]


@router.post("/gallery", status_code=status.HTTP_201_CREATED, response_model=GalleryResponse)
def create_gallery_item(
    payload: GalleryCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.event_id:
        get_user_event_or_404(db, payload.event_id, current_user.id)
    if payload.is_before_after and (not payload.before_image_url or not payload.after_image_url):
        raise HTTPException(
            status_code=400,
            detail="Before-and-after entries require both before and after photos.",
        )
    if not payload.is_before_after and not payload.image_url:
        raise HTTPException(status_code=400, detail="Provide an event photograph or URL.")

    item = GalleryItem(
        user_id=current_user.id,
        event_id=payload.event_id,
        title=payload.title.strip(),
        event_type=payload.event_type.strip(),
        decor_style=payload.decor_style.strip() if payload.decor_style else None,
        description=payload.description.strip(),
        image_url=payload.image_url,
        before_image_url=payload.before_image_url,
        after_image_url=payload.after_image_url,
        is_before_after=payload.is_before_after,
        moderation_status="approved" if settings.is_admin_email(current_user.email) else "pending",
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return GalleryResponse(
        **{
            **{k: getattr(item, k) for k in GalleryResponse.model_fields if hasattr(item, k)},
            "author_name": current_user.name,
        }
    )


@router.get("/reviews", response_model=List[ReviewResponse])
def list_reviews(
    target_type: Optional[str] = Query(default=None),
    testimonials_only: Optional[bool] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    is_admin = settings.is_admin_email(current_user.email)
    query = db.query(CustomerReview)
    if not is_admin:
        query = query.filter(
            or_(CustomerReview.moderation_status == "approved", CustomerReview.user_id == current_user.id)
        )
    if target_type and target_type != "all":
        query = query.filter(CustomerReview.target_type == target_type)
    if testimonials_only:
        query = query.filter(CustomerReview.is_testimonial.is_(True))
    rows = query.order_by(CustomerReview.created_at.desc()).all()
    authors = _author_map(db, [r.user_id for r in rows])
    return [
        ReviewResponse(
            **{
                **{k: getattr(r, k) for k in ReviewResponse.model_fields if hasattr(r, k)},
                "author_name": authors.get(r.user_id, "Organizer"),
            }
        )
        for r in rows
    ]


@router.post("/reviews", status_code=status.HTTP_201_CREATED, response_model=ReviewResponse)
def create_review(
    payload: ReviewCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verified = False
    resolved_vendor_name = payload.vendor_name.strip() if payload.vendor_name else None

    if payload.event_id:
        get_user_event_or_404(db, payload.event_id, current_user.id)
        verified = True

    if payload.target_type.value == "vendor":
        if payload.vendor_id:
            v = db.query(Vendor).filter(Vendor.id == payload.vendor_id).first()
            if not v or (v.user_id and v.user_id != current_user.id):
                raise HTTPException(status_code=404, detail="Vendor not found in your events")
            verified = True
            resolved_vendor_name = resolved_vendor_name or v.vendor_name or v.category
        elif not resolved_vendor_name:
            raise HTTPException(status_code=400, detail="Provide a vendor name or select a saved vendor.")

    if payload.is_testimonial and not verified:
        raise HTTPException(
            status_code=403,
            detail="Only users with a verified Orchestrix event can submit verified testimonials.",
        )

    review = CustomerReview(
        user_id=current_user.id,
        event_id=payload.event_id,
        vendor_id=payload.vendor_id,
        target_type=payload.target_type.value,
        vendor_name=resolved_vendor_name,
        rating=payload.rating,
        title=payload.title.strip(),
        comment=payload.comment.strip(),
        is_testimonial=payload.is_testimonial,
        is_verified_customer=verified,
        moderation_status="approved",
    )
    db.add(review)
    db.commit()
    db.refresh(review)
    return ReviewResponse(
        **{
            **{k: getattr(review, k) for k in ReviewResponse.model_fields if hasattr(review, k)},
            "author_name": current_user.name,
        }
    )


@router.post("/reviews/{review_id}/report", response_model=ReviewResponse)
def report_review(
    review_id: str,
    payload: ReviewReportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    review = db.query(CustomerReview).filter(CustomerReview.id == review_id).first()
    if not review:
        raise HTTPException(status_code=404, detail="Review not found")
    review.report_count += 1
    review.report_reason = payload.reason.strip()
    review.moderation_status = "flagged"
    db.commit()
    db.refresh(review)
    authors = _author_map(db, [review.user_id])
    return ReviewResponse(
        **{
            **{k: getattr(review, k) for k in ReviewResponse.model_fields if hasattr(review, k)},
            "author_name": authors.get(review.user_id, "Organizer"),
        }
    )


@router.get("/stories", response_model=List[SuccessStoryResponse])
def list_success_stories(
    event_type: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    is_admin = settings.is_admin_email(current_user.email)
    query = db.query(SuccessStory)
    if not is_admin:
        query = query.filter(
            or_(SuccessStory.moderation_status == "approved", SuccessStory.user_id == current_user.id)
        )
    if event_type and event_type != "all":
        query = query.filter(SuccessStory.event_type == event_type)
    rows = query.order_by(SuccessStory.created_at.desc()).all()
    authors = _author_map(db, [r.user_id for r in rows])
    return [
        SuccessStoryResponse(
            **{
                **{k: getattr(r, k) for k in SuccessStoryResponse.model_fields if hasattr(r, k)},
                "author_name": authors.get(r.user_id, "Organizer"),
            }
        )
        for r in rows
    ]


@router.post("/stories", status_code=status.HTTP_201_CREATED, response_model=SuccessStoryResponse)
def create_success_story(
    payload: SuccessStoryCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.event_id:
        get_user_event_or_404(db, payload.event_id, current_user.id)
    story = SuccessStory(
        user_id=current_user.id,
        event_id=payload.event_id,
        title=payload.title.strip(),
        event_type=payload.event_type.strip(),
        budget_range=payload.budget_range.strip(),
        services_used=payload.services_used.strip(),
        challenges=payload.challenges.strip(),
        solutions=payload.solutions.strip(),
        outcome=payload.outcome.strip(),
        moderation_status="approved" if settings.is_admin_email(current_user.email) else "pending",
    )
    db.add(story)
    db.commit()
    db.refresh(story)
    return SuccessStoryResponse(
        **{
            **{k: getattr(story, k) for k in SuccessStoryResponse.model_fields if hasattr(story, k)},
            "author_name": current_user.name,
        }
    )


@router.get("/support", response_model=List[SupportRequestResponse])
def list_support_requests(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(SupportRequest)
    if not settings.is_admin_email(current_user.email):
        query = query.filter(SupportRequest.user_id == current_user.id)
    return query.order_by(SupportRequest.created_at.desc()).all()


@router.post("/support", status_code=status.HTTP_201_CREATED, response_model=SupportRequestResponse)
def create_support_request(
    payload: SupportRequestCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.event_id:
        get_user_event_or_404(db, payload.event_id, current_user.id)
    req = SupportRequest(
        user_id=current_user.id,
        event_id=payload.event_id,
        request_type=payload.request_type.value,
        subject=payload.subject.strip(),
        description=payload.description.strip(),
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    return req


# ─── Admin / Moderation Endpoints ──────────────────────────────────────────

@router.patch("/moderation/gallery/{item_id}", response_model=GalleryResponse)
def moderate_gallery_item(
    item_id: str,
    decision: ModerationDecision,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    item = db.query(GalleryItem).filter(GalleryItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Gallery item not found")
    item.moderation_status = decision.status
    db.commit()
    db.refresh(item)
    authors = _author_map(db, [item.user_id])
    return GalleryResponse(
        **{
            **{k: getattr(item, k) for k in GalleryResponse.model_fields if hasattr(item, k)},
            "author_name": authors.get(item.user_id, "Organizer"),
        }
    )


@router.patch("/moderation/reviews/{review_id}", response_model=ReviewResponse)
def moderate_review(
    review_id: str,
    decision: ModerationDecision,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    review = db.query(CustomerReview).filter(CustomerReview.id == review_id).first()
    if not review:
        raise HTTPException(status_code=404, detail="Review not found")
    review.moderation_status = decision.status
    if decision.is_testimonial is not None:
        review.is_testimonial = decision.is_testimonial
    if decision.clear_reports:
        review.report_count = 0
        review.report_reason = None
    db.commit()
    db.refresh(review)
    authors = _author_map(db, [review.user_id])
    return ReviewResponse(
        **{
            **{k: getattr(review, k) for k in ReviewResponse.model_fields if hasattr(review, k)},
            "author_name": authors.get(review.user_id, "Organizer"),
        }
    )


@router.patch("/moderation/stories/{story_id}", response_model=SuccessStoryResponse)
def moderate_story(
    story_id: str,
    decision: ModerationDecision,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    story = db.query(SuccessStory).filter(SuccessStory.id == story_id).first()
    if not story:
        raise HTTPException(status_code=404, detail="Success story not found")
    story.moderation_status = decision.status
    db.commit()
    db.refresh(story)
    authors = _author_map(db, [story.user_id])
    return SuccessStoryResponse(
        **{
            **{k: getattr(story, k) for k in SuccessStoryResponse.model_fields if hasattr(story, k)},
            "author_name": authors.get(story.user_id, "Organizer"),
        }
    )


@router.patch("/moderation/support/{ticket_id}", response_model=SupportRequestResponse)
def update_support_ticket(
    ticket_id: str,
    payload: SupportStatusUpdate,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    ticket = db.query(SupportRequest).filter(SupportRequest.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Support request not found")
    ticket.status = payload.status
    if payload.admin_notes is not None:
        ticket.admin_notes = payload.admin_notes.strip() or None
    db.commit()
    db.refresh(ticket)
    return ticket
