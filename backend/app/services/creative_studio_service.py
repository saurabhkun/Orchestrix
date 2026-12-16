"""Creative Studio AI generation & deterministic concept service."""
from __future__ import annotations

import base64
import json
import logging
import re
from typing import Any, Dict, List, Optional

import httpx

from app.config import settings
from app.models.event import Event
from app.schemas.creative_studio import (
    BudgetAlternative,
    BudgetTier,
    ColorSwatch,
    CreativeContentPayload,
    CreativeGenerateRequest,
    DecorSection,
    DesignType,
)
from app.services.groq_service import groq_service

logger = logging.getLogger(__name__)

_DISCLAIMER = (
    "AI-generated creative concept and cost assumptions are illustrative only — "
    "not verified vendor quotations."
)


class VisualPreviewError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _build_deterministic_concept(
    req: CreativeGenerateRequest,
    event: Optional[Event] = None,
) -> CreativeContentPayload:
    ev_name = (req.event_name or (event.name if event else None) or "Signature Event").strip()
    ev_type = (req.event_type or (event.event_type.value if event and hasattr(event.event_type, "value") else "other")).strip()
    location = (req.location or (event.location if event else None) or "Venue TBD").strip()
    ev_date = (req.event_date or (event.event_date if event else None) or "Date TBD").strip()
    budget = req.target_budget if req.target_budget is not None else (float(event.total_budget) if event else None)
    sub = (req.sub_category or ev_type).lower()

    palettes = {
        "wedding": [
            ColorSwatch(name="Warm Cream", hex="#F3E9D7", role="background"),
            ColorSwatch(name="Marigold Accent", hex="#FF6B35", role="primary"),
            ColorSwatch(name="Sage Foliage", hex="#A8D5A2", role="botanical"),
            ColorSwatch(name="Deep Espresso", hex="#1F1A17", role="typography"),
        ],
        "birthday": [
            ColorSwatch(name="Buttercream", hex="#FBF5E9", role="background"),
            ColorSwatch(name="Tangerine Pop", hex="#FF6B35", role="primary"),
            ColorSwatch(name="Soft Lilac", hex="#B8A1FF", role="secondary"),
            ColorSwatch(name="Ink Charcoal", hex="#1F1A17", role="typography"),
        ],
        "college_fest": [
            ColorSwatch(name="Canvas Sand", hex="#F3E9D7", role="background"),
            ColorSwatch(name="Signal Orange", hex="#FF6B35", role="primary"),
            ColorSwatch(name="Electric Lavender", hex="#B8A1FF", role="accent"),
            ColorSwatch(name="Charcoal Black", hex="#1F1A17", role="typography"),
        ],
        "corporate": [
            ColorSwatch(name="Editorial Paper", hex="#FBF5E9", role="background"),
            ColorSwatch(name="Terracotta Focal", hex="#FF6B35", role="primary"),
            ColorSwatch(name="Mint Slate", hex="#A8D5A2", role="supporting"),
            ColorSwatch(name="Graphite Ink", hex="#1F1A17", role="typography"),
        ],
    }
    colors = palettes.get(ev_type, palettes["corporate"])

    preferred_colors = {
        "lavender": ("Lavender", "#B8A1FF"),
        "lilac": ("Lilac", "#C8A2C8"),
        "silver": ("Silver", "#C0C0C0"),
        "gold": ("Gold", "#D4AF37"),
        "navy": ("Navy", "#243B64"),
        "emerald": ("Emerald", "#167D5A"),
        "sage": ("Sage", "#A8D5A2"),
        "blush": ("Blush", "#E8A6A1"),
        "teal": ("Teal", "#258F91"),
        "burgundy": ("Burgundy", "#722F37"),
        "rose gold": ("Rose Gold", "#B76E79"),
        "black": ("Black", "#1F1A17"),
        "white": ("White", "#FFFFFF"),
    }
    preference_text = (req.preferences or "").lower()
    requested_swatches = [
        ColorSwatch(name=name, hex=hex_value, role="primary" if index == 0 else "secondary")
        for index, (token, (name, hex_value)) in enumerate(preferred_colors.items())
        if re.search(rf"\b{re.escape(token)}\b", preference_text)
    ]
    if requested_swatches:
        colors = list(colors)
        if len(colors) > 1:
            colors[1] = requested_swatches[0]
        if len(requested_swatches) > 1 and len(colors) > 2:
            colors[2] = requested_swatches[1]

    direction = (req.creative_direction or "Editorial Concept").strip()
    theme_name = f"{ev_name} · {direction}"
    if req.design_type == DesignType.poster and sub in ("hackathon", "workshop", "college_fest"):
        theme_name = f"{ev_name} · {sub.replace('_', ' ').title()} {direction}"

    tier_note = {
        BudgetTier.economy: "Prioritizes reusable modular frames, daylight scheduling, and local seasonal blooms.",
        BudgetTier.balanced: "Balances a high-impact stage focal wall with modular ambient lighting and curated table accents.",
        BudgetTier.premium: "Focuses on layered architectural backdrops, sculptural florals, and warm architectural wash lighting.",
    }[req.budget_tier]

    decor = DecorSection(
        stage=(
            f"Framed focal backdrop tailored to {ev_name} with clean modular signage and matte fabric draping."
        ),
        lighting=(
            "Warm 2700K uplighting around perimeter pillars paired with focused pin-spots on the main stage."
        ),
        flowers=(
            "Seasonal local marigold/jasmine garlands or eucalyptus clusters concentrated at high-visibility entryways."
        ),
        backdrops=(
            f"Photo-ready textured arch in {colors[0].name} and {colors[1].name} featuring crisp event typography."
        ),
        table_arrangements=(
            "Low-profile centerpieces with linen runners, bud vases, and printed table numbers for unobstructed sightlines."
        ),
    )

    budget_alts = [
        BudgetAlternative(
            area="Stage & Backdrop",
            premium_option="Custom multi-layer acrylic & laser-cut carpentry stage wall",
            affordable_alternative="Modular wooden truss frame with tensioned fabric print & warm LED strip wash",
            estimated_saving_pct="35-45%",
            cost_assumption="Assumes standard 12x8 ft indoor stage width and reusable venue truss.",
        ),
        BudgetAlternative(
            area="Floral & Table Styling",
            premium_option="Imported exotic blooms across all guest tables",
            affordable_alternative="Seasonal local flowers at entry/stage + foliage/candle clusters on guest tables",
            estimated_saving_pct="40-50%",
            cost_assumption="Assumes 15-25 guest tables with local market sourcing within city limits.",
        ),
    ]

    cost_assumptions = [
        f"Budget tier selected: {req.budget_tier.value}.",
        f"Target creative budget context: INR {budget:,.0f}." if budget is not None else "No ceiling specified; proportions assume mid-size venue.",
        "Estimates exclude municipal venue permits, generator fuel, and last-minute rush fees.",
    ]

    headline = ev_name
    subtitle = (
        f"Join us for {ev_name}"
        if req.design_type == DesignType.invitation
        else f"Build, learn & celebrate at {ev_name}"
    )
    rsvp_text = "RSVP requested 7 days prior" if req.design_type == DesignType.invitation else "Limited seats — register now"

    return CreativeContentPayload(
        theme_name=theme_name,
        description=(
            f"A cohesive {req.budget_tier.value}-tier creative direction for {ev_name} in {location}. {tier_note}"
        ),
        visual_direction=(
            f"{direction} direction: high-contrast editorial layout with "
            f"{colors[1].name} focal highlights on warm {colors[0].name} surfaces."
            if req.creative_direction
            else f"High-contrast editorial layout with {colors[1].name} focal highlights on warm {colors[0].name} surfaces."
        ),
        typography={
            "heading": "Space Grotesk Bold / Editorial Sans",
            "body": "Space Grotesk Regular",
            "accent": "Space Mono Uppercase Labels",
        },
        colors=colors,
        decor=decor,
        moodboard_references=[
            f"Entry welcome board in {colors[0].hex} + crisp black borders",
            "Warm string / uplight canopy for evening transition",
            "Coordinated table stationery & directional signage",
        ],
        budget_alternatives=budget_alts,
        cost_assumptions=cost_assumptions,
        headline=headline,
        subtitle=subtitle,
        date_text=ev_date,
        venue_text=location,
        rsvp_text=rsvp_text,
        cta_text="Confirm Attendance" if req.design_type == DesignType.invitation else "Register Now",
        disclaimer=_DISCLAIMER,
    )


def generate_creative_concept(
    req: CreativeGenerateRequest,
    event: Optional[Event] = None,
) -> Dict[str, Any]:
    ev_name = (req.event_name or (event.name if event else None) or "Orchestrix Event").strip()
    ev_type = (req.event_type or (event.event_type.value if event and hasattr(event.event_type, "value") else "other")).strip()
    location = (req.location or (event.location if event else None) or "Venue TBD").strip()
    ev_date = (req.event_date or (event.event_date if event else None) or "Date TBD").strip()
    budget = req.target_budget if req.target_budget is not None else (float(event.total_budget) if event else None)
    audience = req.audience or (f"{event.guest_count} guests" if event else "General guests")

    if not groq_service.is_available:
        payload = _build_deterministic_concept(req, event)
        return {
            "design_type": req.design_type,
            "title": payload.theme_name,
            "event_type": ev_type,
            "audience": audience,
            "budget_tier": req.budget_tier,
            "target_budget": budget,
            "content": payload,
            "used_ai": False,
            "fallback_reason": "Groq AI unavailable; structured creative concept template applied.",
        }

    system_msg = (
        "You are Orchestrix Creative Director. Generate practical, cohesive event design concepts, "
        "decoration plans, editable invitation/poster copy, and affordable budget alternatives. "
        "Never fabricate verified vendor quotes or claim prices are confirmed. "
        "Respond ONLY with valid JSON."
    )
    user_msg = f"""Create a structured {req.design_type.value} creative concept in JSON:

Event Name: {ev_name}
Event Type: {ev_type} (Sub-category: {req.sub_category or ev_type})
Audience: {req.audience or 'General guests'}
Location: {location}
Date: {ev_date}
Target Budget INR: {budget if budget is not None else 'Not specified'}
Budget Tier: {req.budget_tier.value}
Preferences: {req.preferences or 'None specified'}
Creative Direction: {req.creative_direction or 'Cohesive editorial'}

Return JSON with this exact schema:
{{
  "theme_name": "string",
  "description": "2-3 sentence concept summary",
  "visual_direction": "concrete lighting/material/layout direction",
  "typography": {{"heading": "string", "body": "string", "accent": "string"}},
  "colors": [{{"name": "string", "hex": "#RRGGBB", "role": "string"}}],
  "decor": {{
    "stage": "string",
    "lighting": "string",
    "flowers": "string",
    "backdrops": "string",
    "table_arrangements": "string"
  }},
  "moodboard_references": ["3-5 concrete visual reference cues"],
  "budget_alternatives": [
    {{
      "area": "string",
      "premium_option": "string",
      "affordable_alternative": "string",
      "estimated_saving_pct": "e.g. 30-40%",
      "cost_assumption": "string"
    }}
  ],
  "cost_assumptions": ["2-4 transparent assumptions behind these estimates"],
  "headline": "editable main headline",
  "subtitle": "editable subtitle",
  "date_text": "{ev_date}",
  "venue_text": "{location}",
  "rsvp_text": "RSVP or registration line",
  "cta_text": "short CTA label"
}}"""

    try:
        raw = groq_service.chat_json(
            [{"role": "system", "content": system_msg}, {"role": "user", "content": user_msg}],
            label=f"creative_studio_{req.design_type.value}",
        )
        raw["disclaimer"] = _DISCLAIMER
        parsed = CreativeContentPayload(**raw)
        return {
            "design_type": req.design_type,
            "title": parsed.theme_name,
            "event_type": ev_type,
            "audience": audience,
            "budget_tier": req.budget_tier,
            "target_budget": budget,
            "content": parsed,
            "used_ai": True,
            "fallback_reason": None,
        }
    except Exception as exc:
        logger.warning("Creative Studio Groq generation failed (%s); using deterministic fallback.", type(exc).__name__)
        payload = _build_deterministic_concept(req, event)
        return {
            "design_type": req.design_type,
            "title": payload.theme_name,
            "event_type": ev_type,
            "audience": audience,
            "budget_tier": req.budget_tier,
            "target_budget": budget,
            "content": payload,
            "used_ai": False,
            "fallback_reason": f"Live Groq AI unavailable ({type(exc).__name__}); deterministic concept applied.",
        }


_GENERIC_VISUAL_ERROR = (
    "Could not generate AI visual image right now. Use the built-in poster/invitation canvas or retry shortly."
)
_DAILY_LIMIT_ERROR = "AI image limit for this demo is reached for today. Use the built-in poster canvas."
_KEY_REJECTED_ERROR = "The server's image API key was rejected."
_DISCLAIMER_VISUAL = "AI-generated visual concept for inspiration only."


def _detect_image_mime(raw_bytes: bytes) -> str:
    if raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if raw_bytes.startswith(b"RIFF") and raw_bytes[8:12] == b"WEBP":
        return "image/webp"
    return "image/jpeg"


def _generate_cloudflare_visual_preview(styled_prompt: str) -> Dict[str, str]:
    account_id = (settings.cloudflare_account_id or "").strip()
    api_token = (settings.cloudflare_api_token or "").strip()
    model_name = (settings.cloudflare_image_model or "@cf/black-forest-labs/flux-1-schnell").strip()
    url = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{model_name}"

    try:
        with httpx.Client(timeout=25.0) as client:
            resp = client.post(
                url,
                headers={
                    "Authorization": f"Bearer {api_token}",
                    "Content-Type": "application/json",
                },
                json={"prompt": styled_prompt, "steps": 4},
            )
    except httpx.TimeoutException:
        logger.warning("Cloudflare visual generation failed (status=timeout): request timed out.")
        raise VisualPreviewError(_GENERIC_VISUAL_ERROR, status_code=503) from None
    except httpx.HTTPError as exc:
        logger.warning(
            "Cloudflare visual generation failed (status=network): %s",
            str(exc)[:200],
        )
        raise VisualPreviewError(_GENERIC_VISUAL_ERROR, status_code=503) from None

    if resp.status_code != 200:
        msg_preview = (resp.text or "")[:200]
        logger.warning(
            "Cloudflare visual generation failed (status=%s): %s",
            resp.status_code,
            msg_preview,
        )
        lowered = msg_preview.lower()
        if resp.status_code == 429 or any(k in lowered for k in ("daily", "limit", "quota")):
            raise VisualPreviewError(_DAILY_LIMIT_ERROR, status_code=429)
        if resp.status_code in (401, 403):
            raise VisualPreviewError(_KEY_REJECTED_ERROR, status_code=502)
        raise VisualPreviewError(_GENERIC_VISUAL_ERROR, status_code=503)

    try:
        payload = resp.json()
        b64_raw = ((payload.get("result") or {}).get("image") or "").strip()
        if not b64_raw:
            raise VisualPreviewError("Image model returned no image bytes.", status_code=502)
        raw_bytes = base64.b64decode(b64_raw)
        mime = _detect_image_mime(raw_bytes)
        clean_b64 = base64.b64encode(raw_bytes).decode("ascii")
        return {
            "image_data_url": f"data:{mime};base64,{clean_b64}",
            "model_used": model_name,
            "disclaimer": _DISCLAIMER_VISUAL,
        }
    except VisualPreviewError:
        raise
    except Exception as exc:
        logger.warning(
            "Cloudflare visual response decode failed (status=200): %s",
            str(exc)[:200],
        )
        raise VisualPreviewError(_GENERIC_VISUAL_ERROR, status_code=503) from None


def _generate_gemini_visual_preview(styled_prompt: str) -> Dict[str, str]:
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=(settings.gemini_api_key or "").strip())
        model_name = "gemini-2.5-flash-image"
        response = client.models.generate_content(
            model=model_name,
            contents=styled_prompt,
            config=types.GenerateContentConfig(response_modalities=["IMAGE"]),
        )
        for cand in response.candidates or []:
            for part in cand.content.parts or []:
                inline = getattr(part, "inline_data", None)
                if inline and getattr(inline, "data", None):
                    mime = getattr(inline, "mime_type", None) or "image/png"
                    raw_bytes = inline.data if isinstance(inline.data, bytes) else base64.b64decode(inline.data)
                    b64 = base64.b64encode(raw_bytes).decode("ascii")
                    return {
                        "image_data_url": f"data:{mime};base64,{b64}",
                        "model_used": model_name,
                        "disclaimer": _DISCLAIMER_VISUAL,
                    }
        raise VisualPreviewError("Image model returned no image bytes.", status_code=502)
    except VisualPreviewError:
        raise
    except Exception as exc:
        status_code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
        msg_preview = str(exc)[:200]
        logger.warning(
            "Gemini visual generation failed (status=%s): %s",
            status_code or type(exc).__name__,
            msg_preview,
        )
        lowered = msg_preview.lower()
        if status_code == 429 or "429" in lowered or "quota" in lowered or "resource_exhausted" in lowered:
            raise VisualPreviewError(_DAILY_LIMIT_ERROR, status_code=429) from None
        if status_code == 404 or "404" in lowered or "not found" in lowered:
            raise VisualPreviewError("The configured image model is currently unavailable.", status_code=503) from None
        if status_code in (400, 403) or "403" in lowered or "api_key_invalid" in lowered or "permission_denied" in lowered:
            raise VisualPreviewError(_KEY_REJECTED_ERROR, status_code=502) from None
        raise VisualPreviewError(_GENERIC_VISUAL_ERROR, status_code=503) from None


def generate_visual_preview(prompt: str, design_type: DesignType) -> Dict[str, str]:
    """Optional rate-limited AI visual output (Cloudflare Workers AI first, Gemini fallback)."""
    styled_prompt = (
        f"Clean editorial {design_type.value} visual concept for an event, cohesive color palette, "
        f"high taste architectural lighting and decor photography, no gibberish text overlays: {prompt}"
    )
    if settings.has_cloudflare_image_credentials:
        return _generate_cloudflare_visual_preview(styled_prompt)
    if settings.has_gemini_api_key:
        return _generate_gemini_visual_preview(styled_prompt)
    raise VisualPreviewError(
        "AI visual image generation requires CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN or GEMINI_API_KEY on the server. "
        "You can still download custom invitations and posters directly below.",
        status_code=503,
    )
