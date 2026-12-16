"""Authentication API router."""
from collections import defaultdict, deque
import logging
import threading
import time
from typing import Deque, Dict

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status, Response
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.config import settings
from app.database import get_db
from app.models.user import User
from app.schemas.user import (
    ForgotPasswordRequest,
    ResetPasswordRequest,
    Token,
    UserCreate,
    UserLogin,
    UserResponse,
)
from app.core.security import (
    create_access_token,
    create_password_reset_token,
    extract_unverified_reset_subject,
    hash_password,
    is_jwt_secret_secure,
    verify_password,
    verify_password_reset_token,
)
from app.core.auth import get_current_user, set_auth_cookie, clear_auth_cookie
from app.services.demo_seed_service import seed_evaluator_sample_event_if_empty
from app.services.email_service import (
    build_password_reset_url,
    is_email_delivery_configured,
    send_password_reset_email,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["auth"])

RESET_RATE_LIMIT_MAX_REQUESTS = 3
RESET_RATE_LIMIT_WINDOW_SECONDS = 300.0
GENERIC_FORGOT_PASSWORD_MESSAGE = (
    "If an account exists for that email address, a password reset link has been sent."
)
DEMO_EVALUATOR_EMAIL = "evaluator@orchestrix.ai"
DEMO_EVALUATOR_PASSWORD = "OrchestrixDemo@2026"
DEMO_EVALUATOR_NAME = "Hackathon Evaluator"


def ensure_demo_evaluator_user(db: Session) -> User:
    """Create or return the shared evaluator account for one-click demo access."""
    user = db.query(User).filter(func.lower(User.email) == DEMO_EVALUATOR_EMAIL).first()
    if user:
        return user
    user = User(
        email=DEMO_EVALUATOR_EMAIL,
        name=DEMO_EVALUATOR_NAME,
        hashed_password=hash_password(DEMO_EVALUATOR_PASSWORD),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


class _EmailRateLimiter:
    def __init__(self, max_requests: int = RESET_RATE_LIMIT_MAX_REQUESTS, window_seconds: float = RESET_RATE_LIMIT_WINDOW_SECONDS):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check_and_record(self, email: str) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._buckets[email]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many password reset requests for this email. Please wait a few minutes.",
                )
            bucket.append(now)

    def clear(self) -> None:
        with self._lock:
            self._buckets.clear()


_reset_rate_limiter = _EmailRateLimiter()


def clear_password_reset_rate_limits() -> None:
    """Clear per-email password reset throttling state (used by tests)."""
    _reset_rate_limiter.clear()


def _to_user_response(user: User) -> UserResponse:
    return UserResponse(
        id=user.id,
        email=user.email,
        name=user.name,
        is_admin=settings.is_admin_email(user.email),
        created_at=user.created_at,
    )


@router.post("/register", response_model=Token, status_code=status.HTTP_201_CREATED)
def register(data: UserCreate, response: Response, db: Session = Depends(get_db)):
    """Register a new user account."""
    clean_email = data.email.strip().lower()
    existing_user = db.query(User).filter(func.lower(User.email) == clean_email).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email address already exists"
        )

    if len(data.password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 6 characters long"
        )

    user = User(
        email=clean_email,
        name=data.name.strip(),
        hashed_password=hash_password(data.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    access_token = create_access_token(data={"sub": user.id, "email": user.email})
    set_auth_cookie(response, access_token)

    return Token(
        access_token=access_token,
        token_type="bearer",
        user=_to_user_response(user),
    )


@router.post("/login", response_model=Token)
def login(data: UserLogin, response: Response, db: Session = Depends(get_db)):
    """Authenticate existing user credentials."""
    clean_email = data.email.strip().lower()
    user = db.query(User).filter(func.lower(User.email) == clean_email).first()
    if not user and clean_email == DEMO_EVALUATOR_EMAIL and data.password == DEMO_EVALUATOR_PASSWORD:
        user = ensure_demo_evaluator_user(db)
    if not user or not verify_password(data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if clean_email == DEMO_EVALUATOR_EMAIL:
        seed_evaluator_sample_event_if_empty(db, user)

    access_token = create_access_token(data={"sub": user.id, "email": user.email})
    set_auth_cookie(response, access_token)

    return Token(
        access_token=access_token,
        token_type="bearer",
        user=_to_user_response(user),
    )


@router.post("/demo-login", response_model=Token)
def demo_login(response: Response, db: Session = Depends(get_db)):
    """One-click sign-in for hackathon evaluators using the shared demo account."""
    user = ensure_demo_evaluator_user(db)
    seed_evaluator_sample_event_if_empty(db, user)
    access_token = create_access_token(data={"sub": user.id, "email": user.email})
    set_auth_cookie(response, access_token)

    return Token(
        access_token=access_token,
        token_type="bearer",
        user=_to_user_response(user),
    )


@router.post("/logout")
def logout(response: Response):
    """Clear session authentication cookie."""
    clear_auth_cookie(response)
    return {"message": "Logged out successfully"}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    """Retrieve the authenticated user's profile."""
    return _to_user_response(current_user)


@router.post("/forgot-password")
def forgot_password(
    data: ForgotPasswordRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Send a single-use password reset link via Brevo without leaking whether the email exists."""
    if not is_jwt_secret_secure():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Password reset is unavailable until a secure JWT_SECRET_KEY is configured.",
        )

    clean_email = data.email.strip().lower()
    _reset_rate_limiter.check_and_record(clean_email)

    user = db.query(User).filter(func.lower(User.email) == clean_email).first()
    if user:
        if is_email_delivery_configured():
            reset_token = create_password_reset_token(
                user_id=user.id,
                email=user.email,
                hashed_password=user.hashed_password,
            )
            reset_url = build_password_reset_url(reset_token)
            background_tasks.add_task(
                send_password_reset_email,
                user.email,
                user.name,
                reset_url,
            )
        else:
            logger.warning(
                "Password reset email not queued because BREVO_API_KEY or MAIL_FROM is not configured."
            )

    return {"message": GENERIC_FORGOT_PASSWORD_MESSAGE}


@router.post("/reset-password")
def reset_password(data: ResetPasswordRequest, db: Session = Depends(get_db)):
    """Verify a stateless single-use reset token and update the user's password."""
    if not is_jwt_secret_secure():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset link.",
        )

    if len(data.password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 6 characters long",
        )

    clean_token = (data.token or "").strip()
    user_id = extract_unverified_reset_subject(clean_token)
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset link.",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset link.",
        )

    payload = verify_password_reset_token(clean_token, user.hashed_password)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset link.",
        )

    user.hashed_password = hash_password(data.password)
    db.commit()

    return {"message": "Password reset successfully. Sign in with your new password."}
