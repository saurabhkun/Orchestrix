"""Security and authentication utilities."""
import bcrypt
import jwt
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any

from app.config import settings

INSECURE_JWT_DEFAULTS = {
    "",
    "aventra-super-secure-production-secret-change-me",
    "orchestrix-super-secure-production-secret-change-me",
    "dev-secret",
    "secret",
    "changeme",
    "change-me",
    "your_jwt_secret_key_here",
    "replace_with_a_32_plus_char_random_secret",
}


def is_jwt_secret_secure() -> bool:
    """Return True only when JWT_SECRET_KEY is configured and not a known default/placeholder."""
    clean = (settings.jwt_secret_key or "").strip()
    if len(clean) < 16:
        return False
    lowered = clean.lower()
    if lowered in INSECURE_JWT_DEFAULTS:
        return False
    if "change-me" in lowered or "changeme" in lowered or "placeholder" in lowered:
        return False
    return True


def hash_password(password: str) -> str:
    """Hash password using bcrypt."""
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify password against bcrypt hash."""
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except Exception:
        return False


def create_access_token(data: Dict[str, Any], expires_delta: Optional[timedelta] = None) -> str:
    """Create a signed JWT access token."""
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.access_token_expire_minutes)
    )
    to_encode.update({"exp": expire, "iat": datetime.now(timezone.utc)})
    return jwt.encode(to_encode, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    """Decode and validate a JWT access token."""
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
        )
        if payload.get("purpose") == "password_reset":
            return None
        return payload
    except jwt.PyJWTError:
        return None


def _reset_signing_secret(hashed_password: str) -> str:
    return f"{settings.jwt_secret_key}:{hashed_password}"


def create_password_reset_token(
    *,
    user_id: str,
    email: str,
    hashed_password: str,
    expires_delta: Optional[timedelta] = None,
) -> str:
    """Create a single-use, 15-minute password-reset JWT bound to the user's current password hash."""
    now = datetime.now(timezone.utc)
    expire = now + (expires_delta or timedelta(minutes=settings.password_reset_expire_minutes))
    payload = {
        "sub": user_id,
        "email": email.strip().lower(),
        "purpose": "password_reset",
        "exp": expire,
        "iat": now,
    }
    return jwt.encode(payload, _reset_signing_secret(hashed_password), algorithm=settings.jwt_algorithm)


def extract_unverified_reset_subject(token: str) -> Optional[str]:
    """Read subject from an unverified password-reset JWT strictly to look up the target user."""
    try:
        payload = jwt.decode(
            token,
            options={"verify_signature": False, "verify_exp": False, "verify_aud": False},
        )
    except jwt.PyJWTError:
        return None

    if payload.get("purpose") != "password_reset":
        return None
    sub = payload.get("sub")
    return sub if isinstance(sub, str) and sub.strip() else None


def verify_password_reset_token(token: str, hashed_password: str) -> Optional[Dict[str, Any]]:
    """Verify signature, expiry, and purpose of a password-reset JWT against the user's current password hash."""
    try:
        payload = jwt.decode(
            token,
            _reset_signing_secret(hashed_password),
            algorithms=[settings.jwt_algorithm],
        )
    except jwt.PyJWTError:
        return None

    if payload.get("purpose") != "password_reset":
        return None
    return payload
