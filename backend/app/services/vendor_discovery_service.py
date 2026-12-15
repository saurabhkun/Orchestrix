"""AI-Powered Vendor Discovery, Requirement Extraction & Ranking Service."""
from __future__ import annotations

import json
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

from app.models.event import Event
from app.schemas.vendor import (
    GooglePlaceResult,
    RankedVendorRecommendation,
    VendorDiscoverRequest,
    VendorDiscoverResponse,
    VendorRequirements,
)
from app.services.conversational_planner_service import parse_indian_amount
from app.services.groq_service import groq_service
from app.services.places_service import get_place_details, search_places

logger = logging.getLogger(__name__)

_CATEGORY_KEYWORDS = (
    ("decorator", "Wedding & Event Decorators"),
    ("decor", "Event Decorators"),
    ("floral", "Florists & Decorators"),
    ("florist", "Florists"),
    ("cater", "Caterers"),
    ("photographer", "Photographers"),
    ("photography", "Photographers"),
    ("videograph", "Videographers"),
    ("venue", "Event Venues"),
    ("banquet", "Banquet Halls"),
    ("lawn", "Marriage Lawns & Venues"),
    ("hotel", "Hotels & Event Venues"),
    ("sound", "Sound & AV Rental"),
    ("lighting", "Lighting & AV"),
    ("dj", "DJs & Entertainment"),
    ("entertainment", "Entertainment"),
    ("transport", "Event Transport"),
    ("makeup", "Bridal Makeup"),
)


def _deterministic_extract_requirements(
    prompt: str,
    prev: Optional[VendorRequirements],
    event: Optional[Event] = None,
) -> VendorRequirements:
    req = VendorRequirements(**(prev.model_dump() if prev else {}))
    lower = prompt.lower()

    # Pre-fill missing location/budget/guests from attached event when available
    if event is not None:
        if not req.location and event.location:
            req.location = event.location
        if req.budget_inr is None and event.total_budget:
            req.budget_inr = float(event.total_budget)
        if req.guest_count is None and event.guest_count:
            req.guest_count = int(event.guest_count)

    # Category detection
    for kw, normalized_cat in _CATEGORY_KEYWORDS:
        if re.search(rf"\b{re.escape(kw)}", lower):
            req.category = normalized_cat
            break

    # Result count ("find 5 ...")
    cm = re.search(r"\b(?:find|show|top|get)\s+(\d{1,2})\b", lower)
    if cm:
        req.limit = max(1, min(int(cm.group(1)), 15))

    # Budget
    amt = parse_indian_amount(prompt)
    if amt and amt >= 1000:
        req.budget_inr = amt

    # Guests
    gm = re.search(r"\b(\d{1,5})\s*(?:guests|guest|people|pax|attendees)\b", lower)
    if gm:
        req.guest_count = int(gm.group(1))

    # Location ("near JW Marriott Pune", "in Solapur", "at Bengaluru")
    lm = re.search(
        r"\b(?:near|in|at|around)\s+([A-Za-z0-9\s,.-]{2,80}?)(?=\s+(?:for|within|under|budget|with|\d{2,5}\s+guests|$))",
        prompt,
        re.IGNORECASE,
    )
    if lm:
        loc_val = lm.group(1).strip(" ,.")
        if len(loc_val) >= 2:
            req.location = loc_val

    # Refinements
    if "website" in lower or "websites" in lower:
        req.require_website = True
    if any(w in lower for w in ("affordable", "budget-friendly", "cheaper", "lower cost", "economical")):
        req.affordable_only = True

    service_bits = list(req.required_services)
    for kw, label in (
        ("floral", "Floral design"),
        ("modern", "Modern aesthetic"),
        ("lighting", "Ambient lighting"),
        ("stage", "Stage setup"),
        ("outdoor", "Outdoor setup"),
        ("veg", "Vegetarian catering"),
        ("live", "Live music / AV"),
        ("drone", "Drone coverage"),
    ):
        if re.search(rf"\b{kw}\b", lower) and label not in service_bits:
            service_bits.append(label)
    req.required_services = service_bits
    if service_bits and not req.style_preferences:
        req.style_preferences = ", ".join(service_bits)

    return req


def _extract_requirements_with_ai(
    req_in: VendorDiscoverRequest,
    event: Optional[Event] = None,
) -> Tuple[VendorRequirements, bool, Optional[str]]:
    det = _deterministic_extract_requirements(req_in.prompt, req_in.current_requirements, event=event)
    if not groq_service.is_available:
        return det, False, "Groq AI unavailable; deterministic requirement parser used."

    system_msg = (
        "You extract structured vendor search requirements for Orchestrix AI from natural language "
        "and conversational refinements. Preserve existing slots unless the user explicitly changes them. "
        "Respond ONLY with valid JSON."
    )
    user_msg = f"""User message: {req_in.prompt}
Previous requirements: {json.dumps(det.model_dump(), ensure_ascii=False)}
Recent history: {json.dumps([t.model_dump() for t in req_in.history[-6:]], ensure_ascii=False)}

Return JSON with keys:
{{
  "category": "string or null (e.g. Wedding Decorators, Caterers, Photographers)",
  "location": "string or null (city, neighborhood, or landmark)",
  "budget_inr": <number or null>,
  "guest_count": <integer or null>,
  "style_preferences": "string or null",
  "required_services": ["string"],
  "limit": <integer 1-15>,
  "require_website": <boolean>,
  "affordable_only": <boolean>
}}"""

    try:
        raw = groq_service.chat_json(
            [{"role": "system", "content": system_msg}, {"role": "user", "content": user_msg}],
            label="vendor_discover_extract",
        )
        merged = det.model_dump()
        for key in (
            "category",
            "location",
            "budget_inr",
            "guest_count",
            "style_preferences",
            "required_services",
            "limit",
            "require_website",
            "affordable_only",
        ):
            val = raw.get(key)
            if val is not None and val != "" and val != []:
                merged[key] = val
        return VendorRequirements(**merged), True, None
    except Exception as exc:
        logger.warning("Vendor discovery extraction Groq failed (%s); using deterministic parser.", type(exc).__name__)
        return det, False, f"Live Groq AI unavailable ({type(exc).__name__}); deterministic parser used."


def _score_and_explain_deterministically(
    candidates: List[GooglePlaceResult],
    req: VendorRequirements,
) -> List[RankedVendorRecommendation]:
    loc_tokens = [tok for tok in re.split(r"[\s,]+", (req.location or "").lower()) if len(tok) >= 3]
    cat_tokens = [tok for tok in re.split(r"[\s,&]+", (req.category or "").lower()) if len(tok) >= 3]

    scored: List[RankedVendorRecommendation] = []
    for place in candidates:
        score = 55
        reasons: List[str] = []
        facts: List[str] = []

        addr_lower = (place.address or "").lower()
        name_cat_lower = f"{place.business_name} {place.category or ''}".lower()

        loc_hits = sum(1 for tok in loc_tokens if tok in addr_lower)
        if loc_hits > 0:
            score += min(20, loc_hits * 10)
            reasons.append(f"Located near {req.location}.")
        if place.address:
            facts.append(f"Address: {place.address}")

        cat_hits = sum(1 for tok in cat_tokens if tok in name_cat_lower)
        if cat_hits > 0:
            score += 15
            reasons.append(f"Matches {req.category} category.")
        if place.category:
            facts.append(f"Google category: {place.category}")

        if place.rating is not None:
            score += int(min(10, round(place.rating * 2)))
            rev_str = f" ({place.review_count} reviews)" if place.review_count else ""
            facts.append(f"Google rating: {place.rating:.1f}{rev_str}")
            reasons.append(f"Rated {place.rating:.1f} on Google Places{rev_str}.")

        if place.website_uri:
            facts.append("Official website listed on Google Places.")
        if place.national_phone or place.international_phone:
            facts.append(f"Phone: {place.national_phone or place.international_phone}")
        if place.price_level:
            facts.append(f"Google price level: {place.price_level}")
            if req.affordable_only and "INEXPENSIVE" in place.price_level:
                score += 8
                reasons.append("Marked as lower price tier on Google Places.")

        if not reasons:
            reasons.append("Returned by Google Places Text Search for your query.")

        scored.append(
            RankedVendorRecommendation(
                place=place,
                ai_relevance_score=max(0, min(100, score)),
                match_reasons=reasons,
                verified_facts=facts,
            )
        )

    scored.sort(key=lambda r: r.ai_relevance_score, reverse=True)
    return scored[: req.limit]


def discover_and_rank_vendors(
    req_in: VendorDiscoverRequest,
    *,
    user_key: str,
    event: Optional[Event] = None,
) -> VendorDiscoverResponse:
    requirements, used_ai, fallback_reason = _extract_requirements_with_ai(req_in, event=event)

    # Ask ONE focused follow-up only when essential info (category or location) is missing
    if not requirements.category:
        return VendorDiscoverResponse(
            extracted_requirements=requirements,
            needs_clarification=True,
            follow_up_question="What type of vendor are you looking for (e.g., decorators, caterers, photographers, or venue)?",
            used_ai=used_ai,
            fallback_reason=fallback_reason,
        )
    if not requirements.location:
        return VendorDiscoverResponse(
            extracted_requirements=requirements,
            needs_clarification=True,
            follow_up_question="Which city or landmark area should we search near?",
            used_ai=used_ai,
            fallback_reason=fallback_reason,
        )

    query_parts = [requirements.category]
    if requirements.style_preferences:
        query_parts.append(requirements.style_preferences)
    if requirements.affordable_only:
        query_parts.append("affordable")

    search_resp = search_places(
        query=" ".join(query_parts),
        location=requirements.location,
        category=requirements.category,
        limit=min(15, max(requirements.limit, 8)),
        user_key=user_key,
    )
    candidates = [GooglePlaceResult(**r) for r in search_resp["results"]]

    # Only hydrate Enterprise Place Details automatically if user explicitly filtered for websites
    if requirements.require_website and candidates:
        filtered: List[GooglePlaceResult] = []
        for cand in candidates[:8]:
            try:
                det_dict = get_place_details(cand.place_id)
                hydrated = GooglePlaceResult(**det_dict)
                if hydrated.website_uri:
                    filtered.append(hydrated)
            except Exception:
                continue
        candidates = filtered

    recommendations = _score_and_explain_deterministically(candidates, requirements)

    # Optionally refine explanations & ranking via Groq using ONLY actual Google candidate fields
    if used_ai and groq_service.is_available and recommendations:
        candidate_summary = [
            {
                "place_id": r.place.place_id,
                "name": r.place.business_name,
                "category": r.place.category,
                "address": r.place.address,
                "rating": r.place.rating,
                "review_count": r.place.review_count,
                "price_level": r.place.price_level,
            }
            for r in recommendations
        ]
        try:
            ranked_raw = groq_service.chat_json(
                [
                    {
                        "role": "system",
                        "content": (
                            "You rank real Google Places businesses against event requirements. "
                            "Use ONLY the provided Google Places facts. Never invent prices, availability, "
                            "or unverified claims. Respond ONLY with valid JSON."
                        ),
                    },
                    {
                        "role": "user",
                        "content": (
                            f"Requirements: {json.dumps(requirements.model_dump())}\n"
                            f"Real Google Places Candidates: {json.dumps(candidate_summary)}\n\n"
                            'Return JSON: {"rankings": [{"place_id": "string", "score": 0-100, "reasons": ["string"]}]}'
                        ),
                    },
                ],
                label="vendor_discover_rank",
            )
            by_pid = {r.place.place_id: r for r in recommendations}
            reranked: List[RankedVendorRecommendation] = []
            for item in ranked_raw.get("rankings") or []:
                pid = str(item.get("place_id") or "")
                if pid in by_pid:
                    rec = by_pid.pop(pid)
                    try:
                        rec.ai_relevance_score = max(0, min(100, int(item.get("score", rec.ai_relevance_score))))
                    except (TypeError, ValueError):
                        pass
                    reasons = [str(x).strip() for x in (item.get("reasons") or []) if str(x).strip()]
                    if reasons:
                        rec.match_reasons = reasons[:3]
                    reranked.append(rec)
            for leftover in by_pid.values():
                reranked.append(leftover)
            recommendations = reranked[: requirements.limit]
        except Exception as exc:
            logger.warning("Vendor discovery ranking Groq failed (%s); keeping deterministic ranking.", type(exc).__name__)

    return VendorDiscoverResponse(
        extracted_requirements=requirements,
        needs_clarification=False,
        search_query_used=search_resp["query"],
        recommendations=recommendations,
        used_ai=used_ai,
        fallback_reason=fallback_reason,
    )
