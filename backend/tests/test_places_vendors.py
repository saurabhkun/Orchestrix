"""Integration tests for Google Places API (New) vendor discovery & persistence."""
from types import SimpleNamespace
from unittest.mock import patch

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.database import Base, get_db
from app.main import app
from app.models.vendor import Vendor
from app.services import places_service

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
def setup_db_and_caches(monkeypatch):
    from app.models import budget, event, plan, task, user, vendor  # noqa: F401

    prev_override = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = override_get_db
    Base.metadata.create_all(bind=engine)
    places_service.clear_places_caches()
    monkeypatch.setattr(settings, "google_maps_api_key", "")
    monkeypatch.setattr(settings, "google_places_include_rating", False)
    yield
    places_service.clear_places_caches()
    Base.metadata.drop_all(bind=engine)
    if prev_override is None:
        app.dependency_overrides.pop(get_db, None)
    else:
        app.dependency_overrides[get_db] = prev_override


def _make_mock_client(*, post_fn=None, get_fn=None):
    class _MockClient:
        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url, headers=None, json=None):
            return post_fn(self, url, headers=headers, json=json)

        def get(self, url, headers=None):
            return get_fn(self, url, headers=headers)

    return lambda: _MockClient()


def _register_and_auth(client: TestClient, email: str, name: str = "Planner") -> dict:
    resp = client.post(
        "/api/v1/auth/register",
        json={"email": email, "name": name, "password": "password123"},
    )
    assert resp.status_code == 201
    token = resp.json()["access_token"]
    client.headers["Authorization"] = f"Bearer {token}"
    return resp.json()["user"]


def _create_event(client: TestClient, name: str = "Solapur Reception") -> str:
    resp = client.post(
        "/api/v1/events/",
        json={
            "name": name,
            "event_type": "wedding",
            "planning_mode": "manual",
            "event_date": "2027-04-15",
            "location": "Solapur, Maharashtra",
            "guest_count": 250,
            "total_budget": 500000,
        },
    )
    assert resp.status_code == 201
    return resp.json()["id"]


def test_search_requires_auth():
    client = TestClient(app)
    resp = client.post(
        "/api/vendors/search",
        json={"query": "Wedding photographers", "location": "Solapur"},
    )
    assert resp.status_code == 401


def test_search_missing_api_key_returns_503():
    client = TestClient(app)
    _register_and_auth(client, "nokey@example.com")
    resp = client.post(
        "/api/vendors/search",
        json={"query": "Wedding photographers near Solapur, Maharashtra"},
    )
    assert resp.status_code == 503
    assert "not configured" in resp.json()["detail"].lower()


def test_search_normalizes_google_places_response_and_field_mask(monkeypatch):
    monkeypatch.setattr(settings, "google_maps_api_key", "fake-google-key-for-test")
    captured = {}

    def fake_post(self, url, headers=None, json=None):
        captured["url"] = url
        captured["headers"] = headers
        captured["json"] = json
        return SimpleNamespace(
            status_code=200,
            json=lambda: {
                "places": [
                    {
                        "id": "ChIJTestPlace001",
                        "displayName": {"text": "Deccan Lens Studio", "languageCode": "en"},
                        "formattedAddress": "MG Road, Solapur, Maharashtra 413001",
                        "location": {"latitude": 17.6599, "longitude": 75.9064},
                        "primaryTypeDisplayName": {"text": "Photographer"},
                        "googleMapsUri": "https://maps.google.com/?cid=1001",
                    }
                ]
            },
        )

    client = TestClient(app)
    _register_and_auth(client, "searcher@example.com")

    with patch.object(places_service, "_create_http_client", _make_mock_client(post_fn=fake_post)):
        resp = client.post(
            "/api/vendors/search",
            json={
                "query": "Wedding photographers",
                "location": "Solapur, Maharashtra",
                "category": "Photographer",
                "limit": 5,
            },
        )

    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 1
    assert "near Solapur, Maharashtra" in body["query"]
    item = body["results"][0]
    assert item["place_id"] == "ChIJTestPlace001"
    assert item["business_name"] == "Deccan Lens Studio"
    assert item["address"] == "MG Road, Solapur, Maharashtra 413001"
    assert item["category"] == "Photographer"
    assert item["coordinates"] == {"latitude": 17.6599, "longitude": 75.9064}
    assert item["google_maps_uri"] == "https://maps.google.com/?cid=1001"
    assert item["rating"] is None
    assert item["review_count"] is None

    assert captured["url"] == places_service.PLACES_TEXT_SEARCH_URL
    assert captured["headers"]["X-Goog-Api-Key"] == "fake-google-key-for-test"
    assert "places.rating" not in captured["headers"]["X-Goog-FieldMask"]
    assert "places.googleMapsUri" in captured["headers"]["X-Goog-FieldMask"]
    assert captured["json"]["maxResultCount"] == 5


def test_search_includes_rating_only_when_enabled(monkeypatch):
    monkeypatch.setattr(settings, "google_maps_api_key", "fake-google-key")
    monkeypatch.setattr(settings, "google_places_include_rating", True)
    captured = {}

    def fake_post(self, url, headers=None, json=None):
        captured["mask"] = headers["X-Goog-FieldMask"]
        return SimpleNamespace(
            status_code=200,
            json=lambda: {
                "places": [
                    {
                        "id": "ChIJRated01",
                        "displayName": {"text": "Royal Caterers"},
                        "formattedAddress": "Station Road, Solapur",
                        "rating": 4.7,
                        "userRatingCount": 142,
                    }
                ]
            },
        )

    client = TestClient(app)
    _register_and_auth(client, "rated@example.com")

    with patch.object(places_service, "_create_http_client", _make_mock_client(post_fn=fake_post)):
        resp = client.post("/api/vendors/search", json={"query": "Caterers in Solapur"})

    assert resp.status_code == 200
    assert "places.rating" in captured["mask"]
    assert "places.userRatingCount" in captured["mask"]
    assert resp.json()["results"][0]["rating"] == 4.7
    assert resp.json()["results"][0]["review_count"] == 142


def test_search_handles_quota_timeout_and_rate_limit(monkeypatch):
    monkeypatch.setattr(settings, "google_maps_api_key", "secret-never-leaked")
    client = TestClient(app)
    _register_and_auth(client, "errors@example.com")

    with patch.object(
        places_service,
        "_create_http_client",
        _make_mock_client(post_fn=lambda self, *a, **kw: SimpleNamespace(status_code=429, json=lambda: {})),
    ):
        r429 = client.post("/api/vendors/search", json={"query": "Decorators"})
        assert r429.status_code == 429
        assert "secret-never-leaked" not in r429.text

    def raise_timeout(self, *a, **kw):
        raise httpx.TimeoutException("timed out")

    with patch.object(places_service, "_create_http_client", _make_mock_client(post_fn=raise_timeout)):
        r504 = client.post("/api/vendors/search", json={"query": "Decorators"})
        assert r504.status_code == 504

    with patch.object(
        places_service,
        "_create_http_client",
        _make_mock_client(post_fn=lambda self, *a, **kw: SimpleNamespace(status_code=200, json=lambda: {"places": []})),
    ):
        for _ in range(places_service.RATE_LIMIT_MAX_REQUESTS - 2):
            ok = client.post("/api/vendors/search", json={"query": "Florists"})
            assert ok.status_code == 200

        limited = client.post("/api/vendors/search", json={"query": "Florists"})
        assert limited.status_code == 429


def test_event_vendor_google_place_persistence_and_compliance(monkeypatch):
    monkeypatch.setattr(settings, "google_maps_api_key", "fake-google-key")

    def fake_get(self, url, headers=None):
        assert url.endswith("/ChIJPlaceAlpha")
        return SimpleNamespace(
            status_code=200,
            json=lambda: {
                "id": "ChIJPlaceAlpha",
                "displayName": {"text": "Saffron Lawn & Hall"},
                "formattedAddress": "Hotgi Road, Solapur",
                "location": {"latitude": 17.64, "longitude": 75.92},
                "primaryTypeDisplayName": {"text": "Wedding venue"},
                "googleMapsUri": "https://maps.google.com/?cid=555",
            },
        )

    client_a = TestClient(app)
    user_a = _register_and_auth(client_a, "ownera@example.com")
    event_1 = _create_event(client_a, "Event One")
    event_2 = _create_event(client_a, "Event Two")

    with patch.object(places_service, "_create_http_client", _make_mock_client(get_fn=fake_get)):
        add_resp = client_a.post(
            f"/api/v1/events/{event_1}/vendors/",
            json={
                "category": "Venue",
                "google_place_id": "ChIJPlaceAlpha",
                "vendor_name": "Should Not Be Stored",
                "estimated_cost": 150000,
                "booking_status": "negotiating",
                "notes": "Confirm garden curfew.",
            },
        )
        assert add_resp.status_code == 201
        created = add_resp.json()
        assert created["google_place_id"] == "ChIJPlaceAlpha"
        assert created["user_id"] == user_a["id"]
        assert created["vendor_name"] is None
        assert created["place_details"]["business_name"] == "Saffron Lawn & Hall"
        assert created["place_details"]["address"] == "Hotgi Road, Solapur"

        # DB row must NOT persist Google's restricted business name or contact data
        db = TestingSessionLocal()
        try:
            row = db.query(Vendor).filter(Vendor.id == created["id"]).first()
            assert row is not None
            assert row.google_place_id == "ChIJPlaceAlpha"
            assert row.vendor_name is None
            assert row.contact_name is None
        finally:
            db.close()

        # Duplicate Place ID on the same event must be blocked cleanly (409)
        dup_resp = client_a.post(
            f"/api/v1/events/{event_1}/vendors/",
            json={"category": "Venue", "google_place_id": "ChIJPlaceAlpha"},
        )
        assert dup_resp.status_code == 409

        # Same Place ID on a DIFFERENT event works independently
        add_ev2 = client_a.post(
            f"/api/v1/events/{event_2}/vendors/",
            json={"category": "Venue", "google_place_id": "ChIJPlaceAlpha", "estimated_cost": 90000},
        )
        assert add_ev2.status_code == 201

        # Update quote, status, notes
        upd = client_a.put(
            f"/api/v1/events/{event_1}/vendors/{created['id']}",
            json={"estimated_cost": 160000, "booking_status": "confirmed", "notes": "Advance paid."},
        )
        assert upd.status_code == 200
        assert upd.json()["estimated_cost"] == 160000
        assert upd.json()["booking_status"] == "confirmed"
        assert upd.json()["place_details"]["business_name"] == "Saffron Lawn & Hall"

        # List vendors hydrates live Google details
        listed = client_a.get(f"/api/v1/events/{event_1}/vendors/")
        assert listed.status_code == 200
        assert len(listed.json()) == 1
        assert listed.json()[0]["place_details"]["google_maps_uri"] == "https://maps.google.com/?cid=555"

        # Ownership enforcement: user B cannot access or mutate user A's vendor
        client_b = TestClient(app)
        _register_and_auth(client_b, "otherb@example.com")
        assert client_b.get(f"/api/v1/events/{event_1}/vendors/").status_code == 404
        assert (
            client_b.delete(f"/api/v1/events/{event_1}/vendors/{created['id']}").status_code == 404
        )

        # Removing from event_1 must not delete event_2's link
        del_resp = client_a.delete(f"/api/v1/events/{event_1}/vendors/{created['id']}")
        assert del_resp.status_code == 204
        assert client_a.get(f"/api/v1/events/{event_1}/vendors/").json() == []
        assert len(client_a.get(f"/api/v1/events/{event_2}/vendors/").json()) == 1


def test_lazy_place_details_endpoint_fetches_contact_fields_on_demand(monkeypatch):
    monkeypatch.setattr(settings, "google_maps_api_key", "fake-google-key")
    client = TestClient(app)

    # Unauthenticated access must fail
    assert client.get("/api/vendors/places/ChIJContact123").status_code == 401
    _register_and_auth(client, "contact@example.com")

    captured = {}

    def fake_get(self, url, headers=None):
        captured["url"] = url
        captured["field_mask"] = (headers or {}).get("X-Goog-FieldMask", "")
        return SimpleNamespace(
            status_code=200,
            json=lambda: {
                "id": "places/ChIJContact123",
                "displayName": {"text": "Royal Solapur Caterers"},
                "formattedAddress": "Station Road, Solapur",
                "primaryTypeDisplayName": {"text": "Caterer"},
                "googleMapsUri": "https://maps.google.com/?cid=777",
                "nationalPhoneNumber": "0217 231 4455",
                "internationalPhoneNumber": "+91 217 231 4455",
                "websiteUri": "https://royalsolapur.example.com",
            },
        )

    with patch("app.services.places_service._create_http_client", return_value=_make_mock_client(get_fn=fake_get)()):
        resp = client.get("/api/vendors/places/ChIJContact123")
        assert resp.status_code == 200
        data = resp.json()
        assert data["place_id"] == "ChIJContact123"
        assert data["national_phone"] == "0217 231 4455"
        assert data["international_phone"] == "+91 217 231 4455"
        assert data["website_uri"] == "https://royalsolapur.example.com"
        assert "nationalPhoneNumber" in captured["field_mask"]
        assert "internationalPhoneNumber" in captured["field_mask"]
        assert "websiteUri" in captured["field_mask"]

        # Second call within TTL hits in-memory cache (0 extra Google API calls)
        captured.clear()
        cached_resp = client.get("/api/vendors/places/ChIJContact123")
        assert cached_resp.status_code == 200
        assert captured == {}


def test_ai_vendor_discovery_extraction_ranking_and_refinements(monkeypatch):
    from app.services.groq_service import groq_service

    monkeypatch.setattr(settings, "google_maps_api_key", "fake-google-key")
    monkeypatch.setattr(groq_service, "_available", False)

    client = TestClient(app)
    assert client.post("/api/vendors/discover", json={"prompt": "Find decorators in Pune"}).status_code == 401
    _register_and_auth(client, "discover@example.com")

    # 1. Missing location asks one clarification question without calling Google Places
    clarify = client.post("/api/vendors/discover", json={"prompt": "Find 5 wedding decorators"})
    assert clarify.status_code == 200
    assert clarify.json()["needs_clarification"] is True
    assert clarify.json()["follow_up_question"]

    # 2. Natural-language query extracts fields and ranks real Google Places candidates
    def fake_post(self, url, headers=None, json=None):
        return SimpleNamespace(
            status_code=200,
            json=lambda: {
                "places": [
                    {
                        "id": "places/ChIJPuneDeco1",
                        "displayName": {"text": "Marigold Modern Decor"},
                        "formattedAddress": "Senapati Bapat Rd, near JW Marriott Pune",
                        "primaryTypeDisplayName": {"text": "Wedding Decorator"},
                        "googleMapsUri": "https://maps.google.com/?cid=101",
                    },
                    {
                        "id": "places/ChIJPuneDeco2",
                        "displayName": {"text": "Pune Classic Events"},
                        "formattedAddress": "Kothrud, Pune",
                        "primaryTypeDisplayName": {"text": "Event Planner"},
                        "googleMapsUri": "https://maps.google.com/?cid=102",
                    },
                ]
            },
        )

    with patch("app.services.places_service._create_http_client", return_value=_make_mock_client(post_fn=fake_post)()):
        resp = client.post(
            "/api/vendors/discover",
            json={
                "prompt": "Find 5 modern wedding decorators near JW Marriott Pune for 600 guests within 5 lakh",
                "history": [],
            },
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["needs_clarification"] is False
        assert data["extracted_requirements"]["location"] == "JW Marriott Pune"
        assert data["extracted_requirements"]["guest_count"] == 600
        assert data["extracted_requirements"]["budget_inr"] == 500000
        assert data["extracted_requirements"]["limit"] == 5
        assert len(data["recommendations"]) == 2
        assert data["recommendations"][0]["place"]["business_name"] == "Marigold Modern Decor"
        assert data["recommendations"][0]["ai_relevance_score"] > data["recommendations"][1]["ai_relevance_score"]

        # 3. Conversational refinement preserves previous location & budget
        refined = client.post(
            "/api/vendors/discover",
            json={
                "prompt": "Show me more affordable options with floral experience",
                "history": [{"role": "user", "content": "Find 5 modern wedding decorators near JW Marriott Pune"}],
                "current_requirements": data["extracted_requirements"],
            },
        )
        assert refined.status_code == 200
        ref_req = refined.json()["extracted_requirements"]
        assert ref_req["location"] == "JW Marriott Pune"
        assert ref_req["affordable_only"] is True
        assert "Floral design" in ref_req["required_services"]
