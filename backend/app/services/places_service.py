"""Google Places API (New) client and hydration service."""
from __future__ import annotations

import logging
import threading
import time
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Deque, Dict, List, Optional
from urllib.parse import quote

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

PLACES_TEXT_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"
PLACES_DETAILS_BASE_URL = "https://places.googleapis.com/v1/places"

BASE_SEARCH_FIELDS = (
    "places.id",
    "places.displayName",
    "places.formattedAddress",
    "places.location",
    "places.primaryTypeDisplayName",
    "places.googleMapsUri",
)
RATING_SEARCH_FIELDS = (
    "places.rating",
    "places.userRatingCount",
)

BASE_DETAIL_FIELDS = (
    "id",
    "displayName",
    "formattedAddress",
    "location",
    "primaryTypeDisplayName",
    "googleMapsUri",
    "nationalPhoneNumber",
    "internationalPhoneNumber",
    "websiteUri",
    "priceLevel",
    "photos",
)
RATING_DETAIL_FIELDS = (
    "rating",
    "userRatingCount",
)

DEFAULT_TIMEOUT_SECONDS = 10.0
HYDRATION_CACHE_TTL_SECONDS = 300.0
RATE_LIMIT_MAX_REQUESTS = 15
RATE_LIMIT_WINDOW_SECONDS = 60.0


class PlacesServiceError(Exception):
    """Base error mapped to HTTP status codes by API routers."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class SlidingWindowRateLimiter:
    """Thread-safe per-user sliding window limiter."""

    def __init__(self, max_requests: int = RATE_LIMIT_MAX_REQUESTS, window_seconds: float = RATE_LIMIT_WINDOW_SECONDS):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check_and_record(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._buckets[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                raise PlacesServiceError(
                    "Too many vendor searches in a short period. Please wait a minute before trying again.",
                    status_code=429,
                )
            bucket.append(now)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


search_rate_limiter = SlidingWindowRateLimiter()

# Ephemeral in-process memory cache for request-time Place Details hydration (never written to DB)
_details_cache: Dict[str, tuple[float, Dict[str, Any]]] = {}
_details_cache_lock = threading.Lock()


def clear_places_caches() -> None:
    """Clear in-memory caches and rate limiter state (useful in tests)."""
    search_rate_limiter.reset()
    with _details_cache_lock:
        _details_cache.clear()


def build_text_query(query: str, location: Optional[str] = None, category: Optional[str] = None) -> str:
    """Combine query, category, and location cleanly into a Google Places search string."""
    parts: List[str] = []
    clean_query = (query or "").strip()
    clean_category = (category or "").strip()
    clean_location = (location or "").strip()

    if clean_query:
        parts.append(clean_query)
    if clean_category and clean_category.lower() not in clean_query.lower():
        parts.append(clean_category)

    base = " ".join(parts).strip()
    if clean_location and clean_location.lower() not in base.lower():
        if base:
            return f"{base} near {clean_location}"
        return clean_location
    return base


def _search_field_mask(include_rating: bool) -> str:
    fields = list(BASE_SEARCH_FIELDS)
    if include_rating:
        fields.extend(RATING_SEARCH_FIELDS)
    return ",".join(fields)


def _detail_field_mask(include_rating: bool) -> str:
    fields = list(BASE_DETAIL_FIELDS)
    if include_rating:
        fields.extend(RATING_DETAIL_FIELDS)
    return ",".join(fields)


def _normalize_place(raw: Dict[str, Any], include_rating: bool) -> Dict[str, Any]:
    raw_id = str(raw.get("id") or "").strip()
    if raw_id.startswith("places/"):
        raw_id = raw_id[len("places/"):]

    display_name = raw.get("displayName")
    business_name = (
        display_name.get("text")
        if isinstance(display_name, dict)
        else (str(display_name) if display_name else None)
    )

    primary_type = raw.get("primaryTypeDisplayName")
    category = (
        primary_type.get("text")
        if isinstance(primary_type, dict)
        else (str(primary_type) if primary_type else None)
    )

    loc = raw.get("location")
    coordinates = None
    if isinstance(loc, dict) and loc.get("latitude") is not None and loc.get("longitude") is not None:
        coordinates = {
            "latitude": float(loc["latitude"]),
            "longitude": float(loc["longitude"]),
        }

    photos = raw.get("photos")
    photo_name = None
    if isinstance(photos, list) and photos and isinstance(photos[0], dict):
        raw_photo = str(photos[0].get("name") or "").strip()
        if raw_photo.startswith("places/"):
            photo_name = raw_photo

    result: Dict[str, Any] = {
        "place_id": raw_id,
        "business_name": business_name or "Unnamed business",
        "address": raw.get("formattedAddress"),
        "category": category,
        "coordinates": coordinates,
        "google_maps_uri": raw.get("googleMapsUri"),
        "national_phone": raw.get("nationalPhoneNumber"),
        "international_phone": raw.get("internationalPhoneNumber"),
        "website_uri": raw.get("websiteUri"),
        "price_level": raw.get("priceLevel"),
        "photo_name": photo_name,
    }

    if include_rating:
        if raw.get("rating") is not None:
            result["rating"] = float(raw["rating"])
        if raw.get("userRatingCount") is not None:
            result["review_count"] = int(raw["userRatingCount"])

    return result


def _map_google_http_error(response: httpx.Response) -> PlacesServiceError:
    status = response.status_code
    if status == 400:
        return PlacesServiceError("Invalid vendor search query parameters.", status_code=400)
    if status in (401, 403):
        logger.warning("Google Places API rejected server credentials (status=%s)", status)
        return PlacesServiceError(
            "Google Places API credentials are invalid or restricted on the server.",
            status_code=502,
        )
    if status == 429:
        logger.warning("Google Places API quota exceeded (status=429)")
        return PlacesServiceError(
            "Google Places API quota exceeded. Please try again later.",
            status_code=429,
        )
    logger.warning("Google Places API returned unexpected status=%s", status)
    return PlacesServiceError("Google Places service is temporarily unavailable.", status_code=502)


def _create_http_client() -> httpx.Client:
    return httpx.Client(timeout=DEFAULT_TIMEOUT_SECONDS)


def search_places(
    *,
    query: str,
    location: Optional[str] = None,
    category: Optional[str] = None,
    limit: int = 10,
    user_key: str,
) -> Dict[str, Any]:
    """Search Google Places API (New) using Text Search."""
    api_key = (settings.google_maps_api_key or "").strip()
    if not api_key:
        raise PlacesServiceError(
            "Google Maps vendor search is not configured on the server.",
            status_code=503,
        )

    text_query = build_text_query(query=query, location=location, category=category)
    if len(text_query) < 2:
        raise PlacesServiceError(
            "Provide a search query, category, or location with at least 2 characters.",
            status_code=400,
        )

    search_rate_limiter.check_and_record(user_key)

    clamped_limit = max(1, min(int(limit or 10), 20))
    include_rating = bool(settings.google_places_include_rating)

    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": api_key,
        "X-Goog-FieldMask": _search_field_mask(include_rating),
    }
    payload = {
        "textQuery": text_query,
        "maxResultCount": clamped_limit,
    }

    try:
        with _create_http_client() as client:
            response = client.post(PLACES_TEXT_SEARCH_URL, headers=headers, json=payload)
    except httpx.TimeoutException:
        logger.warning("Google Places Text Search timed out after %.1fs", DEFAULT_TIMEOUT_SECONDS)
        raise PlacesServiceError(
            "Google Places search timed out. Please retry.",
            status_code=504,
        ) from None
    except httpx.HTTPError as exc:
        logger.warning("Google Places Text Search network error: %s", type(exc).__name__)
        raise PlacesServiceError(
            "Could not connect to Google Places service.",
            status_code=502,
        ) from None

    if response.status_code != 200:
        raise _map_google_http_error(response)

    try:
        body = response.json()
    except ValueError:
        raise PlacesServiceError("Invalid response received from Google Places.", status_code=502) from None

    raw_places = body.get("places") or []
    normalized = [
        _normalize_place(item, include_rating)
        for item in raw_places
        if isinstance(item, dict) and item.get("id")
    ]

    return {
        "query": text_query,
        "total": len(normalized),
        "results": normalized,
    }


def get_place_details(place_id: str) -> Dict[str, Any]:
    """Retrieve live Place Details (New) for a saved Google Place ID."""
    clean_id = (place_id or "").strip()
    if clean_id.startswith("places/"):
        clean_id = clean_id[len("places/"):]
    if not clean_id:
        raise PlacesServiceError("Invalid Google Place ID.", status_code=400)

    include_rating = bool(settings.google_places_include_rating)
    cache_key = f"{clean_id}:{int(include_rating)}"
    now = time.monotonic()

    with _details_cache_lock:
        cached = _details_cache.get(cache_key)
        if cached and cached[0] > now:
            return cached[1]

    api_key = (settings.google_maps_api_key or "").strip()
    if not api_key:
        raise PlacesServiceError(
            "Google Maps API key is not configured.",
            status_code=503,
        )

    headers = {
        "X-Goog-Api-Key": api_key,
        "X-Goog-FieldMask": _detail_field_mask(include_rating),
    }
    url = f"{PLACES_DETAILS_BASE_URL}/{quote(clean_id, safe='')}"

    try:
        with _create_http_client() as client:
            response = client.get(url, headers=headers)
    except httpx.TimeoutException:
        raise PlacesServiceError("Timed out loading Google Place details.", status_code=504) from None
    except httpx.HTTPError:
        raise PlacesServiceError("Could not load Google Place details.", status_code=502) from None

    if response.status_code != 200:
        raise _map_google_http_error(response)

    try:
        body = response.json()
    except ValueError:
        raise PlacesServiceError("Invalid response received from Google Places.", status_code=502) from None

    normalized = _normalize_place(body, include_rating)
    if not normalized.get("place_id"):
        normalized["place_id"] = clean_id

    with _details_cache_lock:
        _details_cache[cache_key] = (now + HYDRATION_CACHE_TTL_SECONDS, normalized)

    return normalized


def hydrate_places_map(place_ids: List[str]) -> Dict[str, Dict[str, Any]]:
    """
    Retrieve live details for multiple unique Place IDs concurrently.
    Returns {place_id: {"details": ..., "error": ...}} without failing the whole response.
    """
    unique_ids = []
    seen = set()
    for pid in place_ids:
        clean = (pid or "").strip()
        if clean and clean not in seen:
            seen.add(clean)
            unique_ids.append(clean)

    if not unique_ids:
        return {}

    results: Dict[str, Dict[str, Any]] = {}

    def _fetch(pid: str) -> tuple[str, Optional[Dict[str, Any]], Optional[str]]:
        try:
            return pid, get_place_details(pid), None
        except PlacesServiceError as exc:
            return pid, None, exc.message

    max_workers = min(len(unique_ids), 5)
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        for pid, details, err in pool.map(_fetch, unique_ids):
            results[pid] = {"details": details, "error": err}

    return results
