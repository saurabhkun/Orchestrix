"""Transactional email delivery via Brevo HTTPS API."""
from __future__ import annotations

import logging
from email.utils import parseaddr
from urllib.parse import quote

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

BREVO_SMTP_EMAIL_URL = "https://api.brevo.com/v3/smtp/email"
EMAIL_TIMEOUT_SECONDS = 10.0


def _create_http_client() -> httpx.Client:
    return httpx.Client(timeout=EMAIL_TIMEOUT_SECONDS)


def is_email_delivery_configured() -> bool:
    return bool((settings.brevo_api_key or "").strip() and (settings.mail_from or "").strip())


def build_password_reset_url(reset_token: str) -> str:
    base = (settings.frontend_url or "http://localhost:5173").strip().rstrip("/")
    return f"{base}/reset-password?token={quote(reset_token, safe='')}"


def send_password_reset_email(to_email: str, recipient_name: str, reset_url: str) -> bool:
    """Send password reset instructions through Brevo's HTTPS transactional API.

    Never logs API keys, reset tokens, or full reset URLs.
    """
    api_key = (settings.brevo_api_key or "").strip()
    raw_from = (settings.mail_from or "").strip()
    if not api_key or not raw_from:
        logger.warning("Password reset email skipped: Brevo credentials or MAIL_FROM are not configured.")
        return False

    sender_name, sender_email = parseaddr(raw_from)
    if not sender_email:
        logger.warning("Password reset email skipped: MAIL_FROM does not contain a valid email address.")
        return False

    display_name = sender_name.strip() or "Orchestrix"
    safe_recipient = (recipient_name or "").strip() or to_email

    payload = {
        "sender": {"name": display_name, "email": sender_email},
        "to": [{"email": to_email, "name": safe_recipient}],
        "subject": "Reset your Orchestrix password",
        "textContent": (
            f"Hi {safe_recipient},\n\n"
            "We received a request to reset your Orchestrix account password.\n"
            f"Open this link within {settings.password_reset_expire_minutes} minutes to choose a new password:\n"
            f"{reset_url}\n\n"
            "This link works once. If you did not ask to reset your password, you can ignore this email.\n"
        ),
        "htmlContent": (
            f"<p>Hi {safe_recipient},</p>"
            "<p>We received a request to reset your Orchestrix account password.</p>"
            f"<p><a href=\"{reset_url}\">Reset your password</a> (expires in {settings.password_reset_expire_minutes} minutes and works once).</p>"
            "<p>If you did not request this, you can safely ignore this email.</p>"
        ),
    }

    headers = {
        "api-key": api_key,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    try:
        with _create_http_client() as client:
            response = client.post(BREVO_SMTP_EMAIL_URL, headers=headers, json=payload)
    except httpx.TimeoutException:
        logger.warning("Brevo password reset email request timed out.")
        return False
    except httpx.HTTPError as exc:
        logger.warning("Brevo password reset email network error: %s", type(exc).__name__)
        return False

    if response.status_code not in (200, 201, 202):
        logger.warning("Brevo rejected password reset email request (status=%s)", response.status_code)
        return False

    return True
