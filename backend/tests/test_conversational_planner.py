"""Tests for multilingual conversational planning and Gemini Live ephemeral tokens."""
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.conversational_planner import clear_conversational_rate_limits
from app.config import settings
from app.database import Base, get_db
from app.main import app
from app.services import gemini_live_service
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
def setup_conv_test_env(monkeypatch):
    from app.models import budget, event, plan, task, user, vendor  # noqa: F401

    prev_override = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = override_get_db
    Base.metadata.create_all(bind=engine)
    clear_conversational_rate_limits()
    monkeypatch.setattr(settings, "gemini_api_key", "")
    monkeypatch.setattr(groq_service, "_available", False)

    yield

    clear_conversational_rate_limits()
    Base.metadata.drop_all(bind=engine)
    if prev_override is None:
        app.dependency_overrides.pop(get_db, None)
    else:
        app.dependency_overrides[get_db] = prev_override


def _auth_client(email: str = "convqa@example.com") -> TestClient:
    client = TestClient(app)
    resp = client.post(
        "/api/v1/auth/register",
        json={"email": email, "name": "Conv QA", "password": "password123"},
    )
    assert resp.status_code == 201
    client.headers["Authorization"] = f"Bearer {resp.json()['access_token']}"
    return client


def test_conversational_endpoints_require_auth():
    client = TestClient(app)
    assert client.post("/api/v1/planner/converse", json={"message": "Hello"}).status_code == 401
    assert client.post("/api/v1/planner/live-token", json={}).status_code == 401


def test_hinglish_multiturn_extraction_and_slot_preservation():
    client = _auth_client("hinglish@example.com")

    turn1 = client.post(
        "/api/v1/planner/converse",
        json={
            "message": "Mera shaadi Solapur mein 15 May 2027 ko hai, 250 guests aur 5 lakh budget with vegetarian catering",
            "history": [],
            "current_brief": {},
        },
    )
    assert turn1.status_code == 200
    d1 = turn1.json()
    assert d1["detected_language"] == "hinglish"
    assert d1["used_ai"] is False
    brief1 = d1["updated_brief"]
    assert brief1["event_type"] == "wedding"
    assert brief1["location"] == "Solapur"
    assert brief1["event_date"] == "2027-05-15"
    assert brief1["guest_count"] == 250
    assert brief1["total_budget"] == 500000.0
    assert "Vegetarian catering" in (brief1.get("preferences") or "")
    assert d1["missing_required"] == ["name"]
    assert d1["ready_to_generate"] is False

    # Turn 2 only adds name; all Turn 1 slots must remain intact
    turn2 = client.post(
        "/api/v1/planner/converse",
        json={
            "message": "Is event ka naam Royal Garden Wedding rakho",
            "history": [
                {"role": "user", "content": "Mera shaadi Solapur mein 15 May 2027 ko hai"},
                {"role": "assistant", "content": d1["reply"]},
            ],
            "current_brief": brief1,
        },
    )
    assert turn2.status_code == 200
    d2 = turn2.json()
    assert d2["updated_brief"]["name"] == "Royal Garden Wedding"
    assert d2["updated_brief"]["location"] == "Solapur"
    assert d2["updated_brief"]["total_budget"] == 500000.0
    assert d2["missing_required"] == []
    assert d2["ready_to_generate"] is True


def test_hindi_and_marathi_language_detection_and_indian_numerals():
    client = _auth_client("indic@example.com")

    hi_resp = client.post(
        "/api/v1/planner/converse",
        json={
            "message": "मेरा जन्मदिन पुणे में 2027-08-10 को है, 80 मेहमान और 1.5 लाख बजट",
            "current_brief": {},
        },
    )
    assert hi_resp.status_code == 200
    assert hi_resp.json()["detected_language"] == "hi"
    assert hi_resp.json()["updated_brief"]["total_budget"] == 150000.0

    mr_resp = client.post(
        "/api/v1/planner/converse",
        json={
            "message": "माझ्या बहिणीचे लग्न सोलापूर मध्ये 300 पाहुणे आणि 75k फक्त सजावटीसाठी",
            "current_brief": {},
        },
    )
    assert mr_resp.status_code == 200
    assert mr_resp.json()["detected_language"] == "mr"
    assert mr_resp.json()["updated_brief"]["event_type"] == "wedding"
    assert mr_resp.json()["updated_brief"]["guest_count"] == 300
    assert mr_resp.json()["updated_brief"]["total_budget"] == 75000.0


def test_converse_uses_groq_when_available_and_never_drops_existing_slots(monkeypatch):
    client = _auth_client("groqconv@example.com")
    monkeypatch.setattr(groq_service, "_available", True)

    fake_groq_output = {
        "reply": "What title would you like for this conference?",
        "detected_language": "en",
        "extracted_updates": {
            "total_budget": 800000,
            "preferences": "Keynote stage AV, vegetarian lunch",
        },
        "assumptions": [],
    }

    with patch.object(groq_service, "chat_json", return_value=fake_groq_output):
        resp = client.post(
            "/api/v1/planner/converse",
            json={
                "message": "Increase total budget to 8 lakh and keep vegetarian lunch",
                "current_brief": {
                    "event_type": "corporate",
                    "location": "Bengaluru",
                    "event_date": "2027-10-12",
                    "guest_count": 120,
                    "total_budget": 500000,
                },
            },
        )
    assert resp.status_code == 200
    body = resp.json()
    assert body["used_ai"] is True
    assert body["updated_brief"]["location"] == "Bengaluru"
    assert body["updated_brief"]["event_type"] == "corporate"
    assert body["updated_brief"]["total_budget"] == 800000.0
    assert body["missing_required"] == ["name"]


def test_live_token_missing_key_minting_and_rate_limit(monkeypatch):
    client = _auth_client("voiceqa@example.com")

    missing_resp = client.post("/api/v1/planner/live-token", json={})
    assert missing_resp.status_code == 503

    monkeypatch.setattr(settings, "gemini_api_key", "super-secret-master-gemini-key")
    with patch.object(
        gemini_live_service,
        "_create_ephemeral_auth_token",
        return_value="auth_tokens/ephemeral_demo_token_001",
    ):
        for _ in range(5):
            ok = client.post(
                "/api/v1/planner/live-token",
                json={"preferred_language": "hinglish", "current_brief": {"location": "Pune"}},
            )
            assert ok.status_code == 200
            data = ok.json()
            assert data["token"] == "auth_tokens/ephemeral_demo_token_001"
            assert "BidiGenerateContentConstrained" in data["ws_url"]
            assert "super-secret-master-gemini-key" not in ok.text

        limited = client.post("/api/v1/planner/live-token", json={})
        assert limited.status_code == 429
