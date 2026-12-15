"""Conversational text and Gemini Live voice planner API router."""
from fastapi import APIRouter, Depends, HTTPException, status

from app.config import settings
from app.core.auth import get_current_user
from app.models.user import User
from app.schemas.conversational_planner import (
    ConverseRequest,
    ConverseResponse,
    LiveTokenRequest,
    LiveTokenResponse,
)
from app.services.conversational_planner_service import process_conversational_turn
from app.services.gemini_live_service import GeminiLiveError, provision_live_token
from app.services.places_service import PlacesServiceError, SlidingWindowRateLimiter

router = APIRouter(prefix="/planner", tags=["conversational-planner"])

_converse_limiter = SlidingWindowRateLimiter(max_requests=30, window_seconds=300.0)
_live_token_limiter = SlidingWindowRateLimiter(max_requests=5, window_seconds=900.0)


def clear_conversational_rate_limits() -> None:
    """Reset per-user conversational rate limiters (used in tests)."""
    with _converse_limiter._lock:
        _converse_limiter._buckets.clear()
    with _live_token_limiter._lock:
        _live_token_limiter._buckets.clear()


@router.post("/converse", response_model=ConverseResponse)
def converse_event_requirements(
    payload: ConverseRequest,
    current_user: User = Depends(get_current_user),
):
    """Process one conversational planning turn and update the structured Event Brief."""
    try:
        _converse_limiter.check_and_record(str(current_user.id))
    except PlacesServiceError as exc:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=exc.message) from None

    return process_conversational_turn(payload)


@router.post("/live-token", response_model=LiveTokenResponse)
def create_live_voice_token(
    payload: LiveTokenRequest,
    current_user: User = Depends(get_current_user),
):
    """Issue a short-lived, single-use Gemini Live API ephemeral token for the authenticated user."""
    if not settings.has_gemini_api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gemini Live voice is unavailable because GEMINI_API_KEY is not configured on the server.",
        )

    try:
        _live_token_limiter.check_and_record(str(current_user.id))
    except PlacesServiceError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many voice session requests. Wait a few minutes or continue by typing.",
        ) from None

    try:
        return provision_live_token(
            current_brief=payload.current_brief,
            preferred_language=payload.preferred_language,
        )
    except GeminiLiveError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from None
