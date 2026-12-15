"""Tests for stateless single-use password reset and Brevo transactional email integration."""
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.auth import clear_password_reset_rate_limits
from app.config import settings
from app.core.security import create_access_token, create_password_reset_token
from app.database import Base, get_db
from app.main import app
from app.models.user import User
from app.services import email_service

TEST_DATABASE_URL = "sqlite:///:memory:"
engine = create_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def setup_reset_test_env(monkeypatch):
    from app.models import budget, event, plan, task, user, vendor  # noqa: F401

    prev_override = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = override_get_db
    Base.metadata.create_all(bind=engine)
    clear_password_reset_rate_limits()

    monkeypatch.setattr(settings, "jwt_secret_key", "test-production-secret-key-at-least-32-chars")
    monkeypatch.setattr(settings, "brevo_api_key", "fake-brevo-key")
    monkeypatch.setattr(settings, "mail_from", "Orchestrix <no-reply@example.com>")
    monkeypatch.setattr(settings, "frontend_url", "https://frontend-chi-pied-48.vercel.app")

    yield

    clear_password_reset_rate_limits()
    Base.metadata.drop_all(bind=engine)
    if prev_override is None:
        app.dependency_overrides.pop(get_db, None)
    else:
        app.dependency_overrides[get_db] = prev_override


def _make_mock_http_client(captured: dict, status_code: int = 201):
    class _MockClient:
        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url, headers=None, json=None):
            captured["url"] = url
            captured["headers"] = headers
            captured["json"] = json
            return SimpleNamespace(status_code=status_code)

    return lambda: _MockClient()


def _register_user(client: TestClient, email: str = "Planner@Example.com", password: str = "oldpass123") -> dict:
    resp = client.post(
        "/api/v1/auth/register",
        json={"email": email, "name": "Reset Tester", "password": password},
    )
    assert resp.status_code == 201
    return resp.json()["user"]


def test_forgot_password_refuses_insecure_or_empty_jwt_secret(monkeypatch):
    client = TestClient(app)
    for bad_secret in ["", "aventra-super-secure-production-secret-change-me", "change-me", "short"]:
        monkeypatch.setattr(settings, "jwt_secret_key", bad_secret)
        resp = client.post("/api/v1/auth/forgot-password", json={"email": "anyone@example.com"})
        assert resp.status_code == 503


def test_forgot_password_unknown_email_returns_same_message_and_sends_nothing():
    client = TestClient(app)
    _register_user(client, "known@example.com")
    captured = {}

    with patch.object(email_service, "_create_http_client", _make_mock_http_client(captured)):
        r_unknown = client.post("/api/v1/auth/forgot-password", json={"email": "missing@example.com"})
        assert r_unknown.status_code == 200
        assert captured == {}

        r_known = client.post("/api/v1/auth/forgot-password", json={"email": "KNOWN@example.com"})
        assert r_known.status_code == 200
        assert r_unknown.json() == r_known.json()
        assert captured["url"] == email_service.BREVO_SMTP_EMAIL_URL
        assert captured["headers"]["api-key"] == "fake-brevo-key"
        assert captured["json"]["to"][0]["email"] == "known@example.com"


def test_forgot_password_rate_limits_repeat_requests_for_same_email():
    client = TestClient(app)
    captured = {}

    with patch.object(email_service, "_create_http_client", _make_mock_http_client(captured)):
        for _ in range(3):
            ok = client.post("/api/v1/auth/forgot-password", json={"email": "spam@example.com"})
            assert ok.status_code == 200
        blocked = client.post("/api/v1/auth/forgot-password", json={"email": "SPAM@example.com"})
        assert blocked.status_code == 429


def test_reset_token_cannot_be_used_as_login_session_and_login_token_cannot_reset():
    client = TestClient(app)
    user_data = _register_user(client, "swap@example.com", "initial123")

    db = TestingSessionLocal()
    try:
        db_user = db.query(User).filter(User.id == user_data["id"]).first()
        reset_token = create_password_reset_token(
            user_id=db_user.id,
            email=db_user.email,
            hashed_password=db_user.hashed_password,
        )
    finally:
        db.close()

    # Reset token must NOT authenticate /me
    me_resp = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {reset_token}"})
    assert me_resp.status_code == 401

    # Normal login token must NOT reset password (must return 400, never 401)
    login_token = create_access_token(data={"sub": user_data["id"], "email": user_data["email"]})
    bad_reset = client.post(
        "/api/v1/auth/reset-password",
        json={"token": login_token, "password": "newpassword123"},
    )
    assert bad_reset.status_code == 400


def test_expired_reset_token_returns_400():
    client = TestClient(app)
    user_data = _register_user(client, "expired@example.com", "initial123")

    db = TestingSessionLocal()
    try:
        db_user = db.query(User).filter(User.id == user_data["id"]).first()
        expired_token = create_password_reset_token(
            user_id=db_user.id,
            email=db_user.email,
            hashed_password=db_user.hashed_password,
            expires_delta=timedelta(minutes=-5),
        )
    finally:
        db.close()

    resp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": expired_token, "password": "newpassword123"},
    )
    assert resp.status_code == 400


def test_successful_reset_and_single_use_invalidation_without_auto_login():
    client = TestClient(app)
    _register_user(client, "user@example.com", "oldpass123")
    captured = {}

    with patch.object(email_service, "_create_http_client", _make_mock_http_client(captured)):
        forgot = client.post("/api/v1/auth/forgot-password", json={"email": "USER@Example.com"})
        assert forgot.status_code == 200

    # Extract reset token from sent link
    text_body = captured["json"]["textContent"]
    url_line = next(line.strip() for line in text_body.splitlines() if "reset-password?token=" in line)
    token = parse_qs(urlparse(url_line).query)["token"][0]

    # Too short password fails cleanly with 400
    short_resp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "password": "123"},
    )
    assert short_resp.status_code == 400

    # Successful reset does not set cookie or return access_token
    reset_resp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "password": "newsecurepass99"},
    )
    assert reset_resp.status_code == 200
    assert "access_token" not in reset_resp.json()
    assert "access_token" not in reset_resp.cookies

    # Reusing the exact same token must fail with 400 (single-use via password hash binding)
    reused_resp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token, "password": "anotherpass99"},
    )
    assert reused_resp.status_code == 400

    # Old password no longer logs in; new password works cleanly
    old_login = client.post("/api/v1/auth/login", json={"email": "user@example.com", "password": "oldpass123"})
    assert old_login.status_code == 401
    new_login = client.post("/api/v1/auth/login", json={"email": "user@example.com", "password": "newsecurepass99"})
    assert new_login.status_code == 200
    assert "access_token" in new_login.json()
