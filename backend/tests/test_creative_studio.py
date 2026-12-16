"""Integration tests for Creative Studio module."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.database import Base, get_db
from app.main import app
from app.services.groq_service import groq_service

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
def setup_db(monkeypatch):
    from app.models import budget, creative_studio, event, event_day, plan, task, user, vendor  # noqa: F401
    from app.api import creative_studio as creative_api

    prev_override = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = override_get_db
    Base.metadata.create_all(bind=engine)
    creative_api._visual_limiter.reset()
    monkeypatch.setattr(settings, "gemini_api_key", "")
    yield
    creative_api._visual_limiter.reset()
    Base.metadata.drop_all(bind=engine)
    if prev_override is None:
        app.dependency_overrides.pop(get_db, None)
    else:
        app.dependency_overrides[get_db] = prev_override


def _auth_client(email: str = "creative@example.com") -> TestClient:
    c = TestClient(app)
    r = c.post(
        "/api/v1/auth/register",
        json={"email": email, "name": "Creator", "password": "password123"},
    )
    assert r.status_code == 201
    c.headers["Authorization"] = f"Bearer {r.json()['access_token']}"
    return c


def _create_event(client: TestClient, name: str = "Solapur Sangeet") -> str:
    r = client.post(
        "/api/v1/events/",
        json={
            "name": name,
            "event_type": "wedding",
            "planning_mode": "manual",
            "event_date": "2027-05-15",
            "location": "Solapur",
            "guest_count": 220,
            "total_budget": 350000,
        },
    )
    assert r.status_code == 201
    return r.json()["id"]


def test_creative_auth_and_ownership_guards():
    anon = TestClient(app)
    assert anon.get("/api/v1/creative/designs").status_code == 401
    assert anon.post("/api/v1/creative/generate", json={"design_type": "theme"}).status_code == 401

    owner = _auth_client("owner_cs@example.com")
    ev_id = _create_event(owner)

    other = _auth_client("other_cs@example.com")
    # Other user cannot attach design to owner's event
    assert (
        other.post(
            "/api/v1/creative/designs",
            json={
                "event_id": ev_id,
                "design_type": "theme",
                "title": "Intruder Theme",
                "content": {"theme_name": "X"},
            },
        ).status_code
        == 404
    )


def test_generate_save_update_attach_and_delete_designs(monkeypatch):
    client = _auth_client()
    ev_id = _create_event(client)

    # 1. Deterministic fallback generation (Groq disabled)
    monkeypatch.setattr(groq_service, "_available", False)
    gen = client.post(
        "/api/v1/creative/generate",
        json={
            "design_type": "decor",
            "event_id": ev_id,
            "budget_tier": "economy",
            "preferences": "Marigold and warm string lights",
        },
    )
    assert gen.status_code == 200
    body = gen.json()
    assert body["used_ai"] is False
    assert body["content"]["decor"]["stage"]
    assert len(body["content"]["budget_alternatives"]) >= 1
    assert "not verified vendor quotations" in body["content"]["disclaimer"]

    # 2. Save standalone design, then attach to event and update title
    saved = client.post(
        "/api/v1/creative/designs",
        json={
            "design_type": "invitation",
            "title": "Sangeet Invite Draft",
            "event_type": "wedding",
            "budget_tier": "balanced",
            "target_budget": 350000,
            "content": body["content"],
            "used_ai": False,
        },
    )
    assert saved.status_code == 201
    design_id = saved.json()["id"]
    assert saved.json()["event_id"] is None

    updated = client.put(
        f"/api/v1/creative/designs/{design_id}",
        json={"event_id": ev_id, "title": "Sangeet Invite Final"},
    )
    assert updated.status_code == 200
    assert updated.json()["event_id"] == ev_id
    assert updated.json()["title"] == "Sangeet Invite Final"

    filtered = client.get(f"/api/v1/creative/designs?event_id={ev_id}").json()
    assert len(filtered) == 1
    assert filtered[0]["id"] == design_id

    # Delete
    assert client.delete(f"/api/v1/creative/designs/{design_id}").status_code == 204
    assert client.get("/api/v1/creative/designs").json() == []


def test_generate_uses_canonical_event_details_and_requested_direction(monkeypatch):
    client = _auth_client("canonical-creative@example.com")
    ev_id = _create_event(client, name="Aarohi's 21st Birthday")
    monkeypatch.setattr(groq_service, "_available", False)

    response = client.post(
        "/api/v1/creative/generate",
        json={
            "design_type": "invitation",
            "event_id": ev_id,
            "event_name": "Incorrect browser value",
            "event_type": "wedding",
            "location": "Incorrect venue",
            "event_date": "2099-01-01",
            "target_budget": 1,
            "audience": "2 guests",
            "preferences": "Lavender and silver",
            "creative_direction": "Elegant and modern",
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["target_budget"] == 350000
    assert body["event_type"] == "wedding"
    assert body["audience"] == "220 guests"
    assert "Aarohi's 21st Birthday" in body["content"]["headline"]
    assert body["content"]["date_text"] == "2027-05-15"
    assert body["content"]["venue_text"] == "Solapur"
    assert "#B8A1FF" in [swatch["hex"] for swatch in body["content"]["colors"]]
    assert "#C0C0C0" in [swatch["hex"] for swatch in body["content"]["colors"]]
    assert "Elegant and modern" in body["title"]


def test_visual_preview_requires_key_and_enforces_rate_limit(monkeypatch):
    client = _auth_client("visual@example.com")
    # Missing GEMINI_API_KEY -> 503
    missing = client.post(
        "/api/v1/creative/visual-preview",
        json={"prompt": "Outdoor wedding stage with marigold flowers", "design_type": "moodboard"},
    )
    assert missing.status_code == 503

    # With key + mocked visual output -> 200 up to 5 times, then 429
    monkeypatch.setattr(settings, "gemini_api_key", "fake-gemini-key")
    monkeypatch.setattr(
        "app.api.creative_studio.generate_visual_preview",
        lambda prompt, dt: {
            "image_data_url": "data:image/png;base64,iVBORw0KGgo=",
            "model_used": "gemini-2.5-flash-image",
            "disclaimer": "AI-generated visual concept for inspiration only.",
        },
    )
    for _ in range(5):
        ok = client.post(
            "/api/v1/creative/visual-preview",
            json={"prompt": "Tech hackathon neon retro poster concept", "design_type": "poster"},
        )
        assert ok.status_code == 200
        assert ok.json()["image_data_url"].startswith("data:image/png;base64,")

    limited = client.post(
        "/api/v1/creative/visual-preview",
        json={"prompt": "Another poster concept", "design_type": "poster"},
    )
    assert limited.status_code == 429


def test_cloudflare_visual_preview_provider_order_and_errors(monkeypatch):
    import base64
    import httpx
    from app.services import creative_studio_service as svc

    png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
    png_b64 = base64.b64encode(png_bytes).decode("ascii")

    class _FakeResp:
        def __init__(self, status_code: int, json_body=None, text: str = ""):
            self.status_code = status_code
            self._json = json_body
            self.text = text

        def json(self):
            return self._json

    def _mock_client_factory(handler):
        class _FakeClient:
            def __init__(self, *args, **kwargs):
                self.timeout = kwargs.get("timeout")

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

            def post(self, url, headers=None, json=None):
                return handler(url, headers, json, self.timeout)

        return _FakeClient

    # 1. Provider order: Cloudflare takes precedence over Gemini when both are configured
    monkeypatch.setattr(settings, "cloudflare_account_id", "acct-123")
    monkeypatch.setattr(settings, "cloudflare_api_token", "cf-token-xyz")
    monkeypatch.setattr(settings, "cloudflare_image_model", "@cf/black-forest-labs/flux-1-schnell")
    monkeypatch.setattr(settings, "gemini_api_key", "fake-gemini-key")

    captured = {}

    def _ok_handler(url, headers, payload, timeout):
        captured["url"] = url
        captured["headers"] = headers
        captured["payload"] = payload
        captured["timeout"] = timeout
        return _FakeResp(200, {"success": True, "result": {"image": png_b64}})

    monkeypatch.setattr(svc.httpx, "Client", _mock_client_factory(_ok_handler))
    res = svc.generate_visual_preview("Marigold courtyard stage", svc.DesignType.moodboard)
    assert res["model_used"] == "@cf/black-forest-labs/flux-1-schnell"
    assert res["image_data_url"].startswith("data:image/png;base64,")
    assert res["disclaimer"] == "AI-generated visual concept for inspiration only."
    assert captured["timeout"] == 25.0
    assert "/accounts/acct-123/ai/run/@cf/black-forest-labs/flux-1-schnell" in captured["url"]

    # 2. Cloudflare 429 -> daily limit message
    monkeypatch.setattr(
        svc.httpx,
        "Client",
        _mock_client_factory(lambda *a: _FakeResp(429, text="daily limit exceeded")),
    )
    try:
        svc.generate_visual_preview("Test", svc.DesignType.poster)
        raise AssertionError("Expected VisualPreviewError on 429")
    except svc.VisualPreviewError as exc:
        assert exc.status_code == 429
        assert exc.message == "AI image limit for this demo is reached for today. Use the built-in poster canvas."

    # 3. Cloudflare 401 -> key rejected message
    monkeypatch.setattr(
        svc.httpx,
        "Client",
        _mock_client_factory(lambda *a: _FakeResp(401, text="Unauthorized")),
    )
    try:
        svc.generate_visual_preview("Test", svc.DesignType.poster)
        raise AssertionError("Expected VisualPreviewError on 401")
    except svc.VisualPreviewError as exc:
        assert exc.status_code == 502
        assert exc.message == "The server's image API key was rejected."

    # 4. Cloudflare timeout -> generic 503 message
    def _timeout_handler(*a):
        raise httpx.TimeoutException("timed out")

    monkeypatch.setattr(svc.httpx, "Client", _mock_client_factory(_timeout_handler))
    try:
        svc.generate_visual_preview("Test", svc.DesignType.poster)
        raise AssertionError("Expected VisualPreviewError on timeout")
    except svc.VisualPreviewError as exc:
        assert exc.status_code == 503
        assert "Use the built-in poster/invitation canvas" in exc.message

    # 5. Provider order fallback: unset Cloudflare -> calls Gemini path
    monkeypatch.setattr(settings, "cloudflare_account_id", "")
    monkeypatch.setattr(settings, "cloudflare_api_token", "")
    monkeypatch.setattr(
        svc,
        "_generate_gemini_visual_preview",
        lambda styled: {
            "image_data_url": "data:image/png;base64,iVBORw0KGgo=",
            "model_used": "gemini-2.5-flash-image",
            "disclaimer": "AI-generated visual concept for inspiration only.",
        },
    )
    fallback_res = svc.generate_visual_preview("Test", svc.DesignType.moodboard)
    assert fallback_res["model_used"] == "gemini-2.5-flash-image"
