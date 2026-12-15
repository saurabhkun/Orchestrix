"""Multilingual conversational event intake and requirement extraction service."""
from __future__ import annotations

from datetime import date, timedelta
import json
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

from app.schemas.conversational_planner import (
    ConversationEventBrief,
    ConverseRequest,
    ConverseResponse,
    MandatoryExpenseBrief,
)
from app.schemas.event import EventType
from app.services.groq_service import groq_service

logger = logging.getLogger(__name__)

REQUIRED_BRIEF_ORDER = (
    "event_type",
    "location",
    "event_date",
    "guest_count",
    "total_budget",
    "name",
)

_MONTH_MAP = {
    "jan": 1, "january": 1, "janwari": 1,
    "feb": 2, "february": 2, "farwari": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5, "mai": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}

_MARATHI_DEVANAGARI = (
    "आहे", "माझ्या", "माझी", "साठी", "लग्न", "वाढदिवस", "पाहुणे",
    "खर्च", "मध्ये", "ठेवा", "मला", "हवे", "करूया", "करायचे", "बहिणीचे",
)
_MARATHI_ROMAN = (
    "lagna", "vadhdivas", "pahune", "madhe", "kitti", "kharch",
    "sathi", "ahe", "mala", "amhi", "aamhi", "tumhi",
)
_HINGLISH_MARKERS = (
    "shaadi", "shadi", "vivah", "janmadin", "mehman", "log", "mein",
    "hain", "hai", "chahiye", "karna", "kharcha", "lakh", "hajar",
    "hazaar", "crore", "mera", "hamara", "humara", "ke liye", "batao", "rakho",
)

_SYSTEM_PROMPT = """You are Orchestrix AI's conversational event planner assistant.
Help the user plan an event naturally through conversation across English, Hindi (Devanagari or Hinglish), and Marathi (Devanagari or Romanized).

RULES:
1. Mirror the user's language/script (or follow preferred_language if explicitly set other than "auto").
   - "hi": natural Hindi (Devanagari or conversational Hindi as user uses)
   - "mr": natural Marathi
   - "hinglish": natural Romanized Hindi/English blend
   - "en": natural English
2. NEVER re-ask for fields already filled in current_brief unless the user asks to modify them.
3. Ask ONLY ONE concise follow-up question for the highest-priority missing required field:
   Priority order: event_type -> location -> event_date -> guest_count -> total_budget -> name.
4. Preserve previously extracted values in extracted_updates unless the user explicitly changed them.
5. All structured fields MUST use canonical formats:
   - event_type: one of "wedding", "birthday", "college_fest", "community", "corporate", "other" (or null if unknown)
   - event_date: ISO "YYYY-MM-DD" relative to today's date provided (or null if unknown)
   - guest_count: positive integer (or null)
   - total_budget: INR numeric float >= 1000 (convert "5 lakh" -> 500000, "50k" -> 50000, "1.5 cr" -> 15000000; or null)
   - name: concise event title if stated (or null)
   - location: city/venue string (or null)
   - description: brief 1-sentence event scope (or null)
   - preferences: comma-separated constraints like vegetarian food, curfew, acoustic band, no stage fireworks (append/preserve notes cleanly)
   - mandatory_expenses: list of {"name": str, "amount": float} for fixed mandatory costs like venue deposit
6. If you safely infer a field (e.g. "shaadi" -> event_type="wedding"), include the field name in inferred_fields and list the short assumption in assumptions so the user can confirm.
7. Never invent budgets, dates, locations, or guest counts that the user did not indicate.

Return ONLY valid JSON with exact keys:
{
  "reply": "string - concise reply in user's language with at most 1 follow-up question, or asking confirmation to generate the 3-agent plan when all 6 required fields are ready",
  "detected_language": "en" | "hi" | "mr" | "hinglish",
  "extracted_updates": {
    "name": string|null,
    "event_type": string|null,
    "event_date": string|null,
    "location": string|null,
    "guest_count": number|null,
    "total_budget": number|null,
    "description": string|null,
    "preferences": string|null,
    "mandatory_expenses": [{"name": string, "amount": number}],
    "inferred_fields": [string]
  },
  "assumptions": [string]
}"""


def detect_language(text: str, preferred: str = "auto") -> str:
    if preferred in ("en", "hi", "mr", "hinglish"):
        return preferred
    sample = (text or "").strip()
    lower = sample.lower()
    if any("\u0900" <= ch <= "\u097f" for ch in sample):
        if any(tok in sample for tok in _MARATHI_DEVANAGARI):
            return "mr"
        return "hi"
    if any(re.search(rf"\b{re.escape(w)}\b", lower) for w in _MARATHI_ROMAN):
        return "mr"
    if any(re.search(rf"\b{re.escape(w)}\b", lower) for w in _HINGLISH_MARKERS):
        return "hinglish"
    return "en"


def parse_indian_amount(raw_text: str) -> Optional[float]:
    """Normalize INR expressions like '5 lakh', '1.5 cr', '75k', '50 hajar', '1.5 लाख'."""
    text = (raw_text or "").lower().replace(",", "")
    m = re.search(r"(\d+(?:\.\d+)?)\s*(?:crore|crores|cr|करोड़|कोटी)(?=\s|$|[,.!?\u0964])", text)
    if m:
        return round(float(m.group(1)) * 10_000_000, 2)
    m = re.search(r"(\d+(?:\.\d+)?)\s*(?:lakh|lakhs|lac|lacs|l|लाख)(?=\s|$|[,.!?\u0964])", text)
    if m:
        return round(float(m.group(1)) * 100_000, 2)
    m = re.search(r"(\d+(?:\.\d+)?)\s*(?:hajar|hazaar|k|thousand|हजार)(?=\s|$|[,.!?\u0964])", text)
    if m:
        return round(float(m.group(1)) * 1_000, 2)
    m = re.search(r"(?:₹|rs\.?|inr|budget(?:\s+is|\s+of)?)\s*(\d{4,9}(?:\.\d+)?)", text)
    if m:
        return round(float(m.group(1)), 2)
    return None


def parse_iso_date(raw_text: str, today: Optional[date] = None) -> Optional[str]:
    """Extract and normalize dates to YYYY-MM-DD."""
    ref = today or date.today()
    text = (raw_text or "").strip()

    # Strict ISO
    m = re.search(r"\b(20\d{2}-\d{2}-\d{2})\b", text)
    if m:
        try:
            date.fromisoformat(m.group(1))
            return m.group(1)
        except ValueError:
            pass

    # DD/MM/YYYY or DD-MM-YYYY
    m = re.search(r"\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b", text)
    if m:
        day_v, month_v, year_v = int(m.group(1)), int(m.group(2)), int(m.group(3))
        try:
            return date(year_v, month_v, day_v).isoformat()
        except ValueError:
            pass

    # "15 May 2027" or "15 May"
    m = re.search(r"\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-zA-Z]+)(?:\s+(20\d{2}))?\b", text)
    if m:
        month_num = _MONTH_MAP.get(m.group(2).lower())
        if month_num:
            day_num = int(m.group(1))
            year_num = int(m.group(3)) if m.group(3) else ref.year
            try:
                parsed = date(year_num, month_num, day_num)
                if not m.group(3) and parsed < ref:
                    parsed = date(year_num + 1, month_num, day_num)
                return parsed.isoformat()
            except ValueError:
                pass

    # "May 15 2027"
    m = re.search(r"\b([a-zA-Z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b", text)
    if m:
        month_num = _MONTH_MAP.get(m.group(1).lower())
        if month_num:
            day_num = int(m.group(2))
            year_num = int(m.group(3)) if m.group(3) else ref.year
            try:
                parsed = date(year_num, month_num, day_num)
                if not m.group(3) and parsed < ref:
                    parsed = date(year_num + 1, month_num, day_num)
                return parsed.isoformat()
            except ValueError:
                pass

    lower = text.lower()
    if "next month" in lower or "agla mahina" in lower or "pudhil mahina" in lower:
        return (ref + timedelta(days=30)).isoformat()

    return None


def _normalize_event_type(raw_val: Any) -> Optional[EventType]:
    if not raw_val:
        return None
    s = str(raw_val).strip().lower()
    aliases = {
        "wedding": EventType.wedding, "shaadi": EventType.wedding, "shadi": EventType.wedding,
        "lagna": EventType.wedding, "vivah": EventType.wedding, "marriage": EventType.wedding,
        "reception": EventType.wedding, "sangeet": EventType.wedding,
        "लग्न": EventType.wedding, "शादी": EventType.wedding, "विवाह": EventType.wedding,
        "birthday": EventType.birthday, "janmadin": EventType.birthday, "vadhdivas": EventType.birthday,
        "जन्मदिन": EventType.birthday, "वाढदिवस": EventType.birthday,
        "college_fest": EventType.college_fest, "fest": EventType.college_fest,
        "college fest": EventType.college_fest, "annual day": EventType.college_fest,
        "corporate": EventType.corporate, "conference": EventType.corporate,
        "seminar": EventType.corporate, "summit": EventType.corporate, "offsite": EventType.corporate,
        "community": EventType.community, "utsav": EventType.community, "gathering": EventType.community,
        "other": EventType.other,
    }
    if s in aliases:
        return aliases[s]
    for key, enum_val in aliases.items():
        if key in s:
            return enum_val
    return None


def _deterministic_extract_updates(message: str, current_brief: ConversationEventBrief) -> Tuple[Dict[str, Any], List[str]]:
    """Fallback multilingual extractor using explicit regex & phrase heuristics."""
    updates: Dict[str, Any] = {}
    assumptions: List[str] = []
    inferred: List[str] = list(current_brief.inferred_fields or [])
    lower = message.lower()

    # Event type
    detected_type = _normalize_event_type(lower)
    if detected_type is not None:
        updates["event_type"] = detected_type.value
        if detected_type.value not in ("wedding", "birthday", "corporate", "community", "college_fest") or not re.search(
            rf"\b{detected_type.value}\b", lower
        ):
            if "event_type" not in inferred:
                inferred.append("event_type")
            assumptions.append(f"Interpreted event type as {detected_type.value}.")

    # Budget
    amt = parse_indian_amount(message)
    if amt and amt >= 1000:
        updates["total_budget"] = amt

    # Guests
    gm = re.search(
        r"\b(\d{1,5})\s*(?:guests|guest|people|persons|pax|log|logo|lok|pahune|mehman|मेहमान|पाहुणे)(?=\s|$|[,.!?\u0964])",
        lower,
    )
    if gm:
        g_val = int(gm.group(1))
        if g_val >= 1:
            updates["guest_count"] = g_val

    # Date
    parsed_date = parse_iso_date(message)
    if parsed_date:
        updates["event_date"] = parsed_date

    # Location heuristics ("in Solapur", "Solapur mein", "Solapur madhe", "at Pune")
    lm = re.search(
        r"(?:\b(?:in|at)\s+([A-Za-z\u0900-\u097F][A-Za-z\u0900-\u097F\s,.-]{1,40}?))(?=\s+(?:on|for|with|budget|ki|ka|madhe|mein|ko|pe|$|[0-9]))",
        message,
        re.IGNORECASE,
    )
    if not lm:
        lm = re.search(
            r"(?:shaadi|shadi|lagna|vivah|wedding|birthday|janmadin|vadhdivas|event|party|conference|fest|function|ko|ka|ki|for|in|at|\b)\s*([A-Za-z\u0900-\u097F]{2,25}(?:\s+[A-Za-z\u0900-\u097F]{2,20})?)\s+(?:mein|madhe|me)\b",
            message,
            re.IGNORECASE,
        )
    if lm:
        loc_clean = lm.group(1).strip(" ,.")
        # Strip leading Hindi/Marathi pronouns or event keywords if captured
        loc_clean = re.sub(
            r"^(?:mera|meri|mazya|maza|hamara|shaadi|shadi|lagna|vivah|wedding|birthday|janmadin|vadhdivas|event|party|mein|madhe|मेरा|मेरी|माझ्या|लग्न|शादी)\s+",
            "",
            loc_clean,
            flags=re.IGNORECASE,
        ).strip()
        if len(loc_clean) >= 2 and not loc_clean.isdigit():
            updates["location"] = loc_clean

    # Title heuristic ("called X", "named X", or explicit quoted name)
    nm = re.search(r'(?:called|named|title(?:\s+is)?|naam)\s+["\']?([A-Za-z0-9\s&\'-]{3,60})["\']?', message, re.IGNORECASE)
    if nm:
        clean_title = re.sub(
            r"\s+(?:rakho|rakhna|rakhiye|theva|karo|hai|ahe)$",
            "",
            nm.group(1).strip(" ."),
            flags=re.IGNORECASE,
        ).strip()
        if clean_title:
            updates["name"] = clean_title

    # Preferences hints
    pref_bits: List[str] = []
    for kw, note in (
        ("veg", "Vegetarian catering"),
        ("vegetarian", "Vegetarian catering"),
        ("shakahari", "Vegetarian catering"),
        ("acoustic", "Acoustic music setup"),
        ("curfew", "Sound curfew constraint"),
        ("outdoor", "Outdoor venue preference"),
        ("garden", "Garden setting preference"),
        ("lawn", "Lawn venue preference"),
    ):
        if re.search(rf"\b{kw}\b", lower) and note not in pref_bits:
            pref_bits.append(note)
    if pref_bits:
        existing_prefs = [p.strip() for p in (current_brief.preferences or "").split(",") if p.strip()]
        for bit in pref_bits:
            if bit not in existing_prefs:
                existing_prefs.append(bit)
        updates["preferences"] = ", ".join(existing_prefs)

    # Contextual direct-answer fallback when the user answers the exact single missing slot
    current_missing = compute_missing_required(current_brief)
    next_missing = current_missing[0] if current_missing else None
    stripped_msg = message.strip(" .!?\"'")
    if next_missing == "name" and "name" not in updates and 2 <= len(stripped_msg) <= 120:
        if (
            stripped_msg.lower() not in {"ok", "okay", "yes", "no", "haan", "nahi", "ho", "nope"}
            and not stripped_msg.isdigit()
            and not updates.get("event_date")
            and not updates.get("total_budget")
            and not updates.get("guest_count")
            and not updates.get("location")
        ):
            updates["name"] = stripped_msg
    elif (
        next_missing == "location"
        and "location" not in updates
        and 2 <= len(stripped_msg) <= 80
        and not stripped_msg.isdigit()
        and not updates.get("event_date")
        and not updates.get("total_budget")
        and not updates.get("guest_count")
        and not updates.get("name")
    ):
        updates["location"] = stripped_msg
    elif next_missing == "guest_count" and "guest_count" not in updates and not updates.get("total_budget") and not updates.get("event_date"):
        num_only = re.search(r"\b(\d{1,5})\b", stripped_msg)
        if num_only:
            g_val = int(num_only.group(1))
            if g_val >= 1:
                updates["guest_count"] = g_val

    if inferred:
        updates["inferred_fields"] = inferred
    return updates, assumptions


def _merge_brief(current: ConversationEventBrief, raw_updates: Dict[str, Any]) -> ConversationEventBrief:
    data = current.model_dump()
    if not isinstance(raw_updates, dict):
        return current

    if raw_updates.get("name") and isinstance(raw_updates["name"], str) and raw_updates["name"].strip():
        data["name"] = raw_updates["name"].strip()[:200]

    ev_type = _normalize_event_type(raw_updates.get("event_type"))
    if ev_type is not None:
        data["event_type"] = ev_type

    if raw_updates.get("event_date"):
        parsed = parse_iso_date(str(raw_updates["event_date"]))
        if parsed:
            data["event_date"] = parsed

    if raw_updates.get("location") and isinstance(raw_updates["location"], str) and raw_updates["location"].strip():
        data["location"] = raw_updates["location"].strip()[:250]

    if raw_updates.get("guest_count") is not None:
        try:
            g = int(float(raw_updates["guest_count"]))
            if g >= 1:
                data["guest_count"] = g
        except (TypeError, ValueError):
            pass

    if raw_updates.get("total_budget") is not None:
        raw_b = raw_updates["total_budget"]
        b_val: Optional[float] = None
        if isinstance(raw_b, (int, float)):
            b_val = float(raw_b)
        elif isinstance(raw_b, str):
            b_val = parse_indian_amount(raw_b)
            if b_val is None:
                try:
                    b_val = float(raw_b.replace(",", "").strip())
                except ValueError:
                    b_val = None
        if b_val is not None and b_val >= 1000:
            data["total_budget"] = b_val

    if raw_updates.get("description") and isinstance(raw_updates["description"], str) and raw_updates["description"].strip():
        data["description"] = raw_updates["description"].strip()[:500]

    if raw_updates.get("preferences") and isinstance(raw_updates["preferences"], str) and raw_updates["preferences"].strip():
        data["preferences"] = raw_updates["preferences"].strip()[:500]

    if isinstance(raw_updates.get("mandatory_expenses"), list):
        valid_mand: List[Dict[str, Any]] = []
        for item in raw_updates["mandatory_expenses"]:
            if isinstance(item, dict) and item.get("name"):
                try:
                    amt = float(item.get("amount", 0))
                    if amt > 0:
                        valid_mand.append({"name": str(item["name"]).strip()[:120], "amount": amt})
                except (TypeError, ValueError):
                    continue
        if valid_mand:
            data["mandatory_expenses"] = valid_mand

    if isinstance(raw_updates.get("inferred_fields"), list):
        merged_inf = list(dict.fromkeys(list(data.get("inferred_fields") or []) + [str(x) for x in raw_updates["inferred_fields"] if x]))
        data["inferred_fields"] = merged_inf

    return ConversationEventBrief(**data)


def compute_missing_required(brief: ConversationEventBrief) -> List[str]:
    missing: List[str] = []
    if not brief.event_type:
        missing.append("event_type")
    if not brief.location or not brief.location.strip():
        missing.append("location")
    if not brief.event_date:
        missing.append("event_date")
    if not brief.guest_count or brief.guest_count < 1:
        missing.append("guest_count")
    if not brief.total_budget or brief.total_budget < 1000:
        missing.append("total_budget")
    if not brief.name or not brief.name.strip():
        missing.append("name")
    return missing


_QUESTIONS: Dict[str, Dict[str, str]] = {
    "en": {
        "event_type": "What type of event are you planning (wedding, birthday, corporate event, college fest, or community gathering)?",
        "location": "Which city or venue area will host the event?",
        "event_date": "What is your target date for the event?",
        "guest_count": "Roughly how many guests do you expect?",
        "total_budget": "What is your total budget ceiling in INR?",
        "name": "What would you like to name this event?",
        "ready": "I have everything needed for the brief. Review the summary on the right and click Generate plan when ready.",
    },
    "hinglish": {
        "event_type": "Aap kis tarah ka event plan kar rahe hain (shaadi, birthday, corporate ya college fest)?",
        "location": "Yeh event kis shehar ya venue area mein hoga?",
        "event_date": "Event ki date kya rakhni hai?",
        "guest_count": "Lagbhag kitne guests aane ki ummeed hai?",
        "total_budget": "Total budget kitna rakhna hai (INR mein)?",
        "name": "Is event ka naam kya rakhein?",
        "ready": "Saari zaroori details mil gayi hain. Right side mein summary check karein aur ready hone par Generate plan click karein.",
    },
    "hi": {
        "event_type": "आप किस प्रकार का कार्यक्रम (शादी, जन्मदिन, कॉर्पोरेट या कॉलेज फेस्ट) प्लान कर रहे हैं?",
        "location": "यह कार्यक्रम किस शहर या स्थान पर होगा?",
        "event_date": "कार्यक्रम की तारीख क्या तय करनी है?",
        "guest_count": "लगभग कितने मेहमान शामिल होंगे?",
        "total_budget": "आपका कुल बजट (INR में) कितना है?",
        "name": "इस कार्यक्रम का नाम क्या रखना है?",
        "ready": "सभी ज़रूरी जानकारी मिल गई है। दाईं ओर सारांश जांचें और तैयार होने पर प्लान जनरेट करें।",
    },
    "mr": {
        "event_type": "तुम्ही कोणता कार्यक्रम (लग्न, वाढदिवस, कॉर्पोरेट किंवा कॉलेज फेस्ट) नियोजित करत आहात?",
        "location": "हा कार्यक्रम कोणत्या शहरात किंवा ठिकाणी होणार आहे?",
        "event_date": "कार्यक्रमाची तारीख कोणती ठेवायची आहे?",
        "guest_count": "अंदाजे किती पाहुणे येतील?",
        "total_budget": "तुमचे एकूण बजेट (INR मध्ये) किती आहे?",
        "name": "या कार्यक्रमाला काय नाव द्यायचे?",
        "ready": "सर्व आवश्यक माहिती मिळाली आहे. उजवीकडे सारांश तपासा आणि तयार असल्यावर प्लॅन तयार करा.",
    },
}


def _fallback_reply(lang: str, missing: List[str]) -> str:
    bank = _QUESTIONS.get(lang, _QUESTIONS["en"])
    if not missing:
        return bank["ready"]
    return bank.get(missing[0], bank["ready"])


def process_conversational_turn(req: ConverseRequest) -> ConverseResponse:
    """Process one user turn (English/Hindi/Marathi/Hinglish) and update the structured brief."""
    detected_lang = detect_language(req.message, req.preferred_language)
    today_iso = date.today().isoformat()

    if groq_service.is_available:
        recent_history = [
            {"role": m.role, "content": m.content}
            for m in req.history[-10:]
        ]
        context_payload = {
            "today_iso": today_iso,
            "preferred_language": req.preferred_language,
            "detected_input_language": detected_lang,
            "current_brief": req.current_brief.model_dump(mode="json"),
        }
        messages = [
            {"role": "system", "content": _SYSTEM_PROMPT},
            {
                "role": "system",
                "content": f"Context JSON: {json.dumps(context_payload, ensure_ascii=False)}",
            },
            *recent_history,
            {"role": "user", "content": req.message},
        ]
        try:
            raw = groq_service.chat_json(messages, label="conversational-planner")
            updated_brief = _merge_brief(req.current_brief, raw.get("extracted_updates") or {})
            # Deterministic parser supplements anything Groq missed on Indian numerals/dates
            det_updates, det_assumptions = _deterministic_extract_updates(req.message, updated_brief)
            for k in ("event_date", "total_budget", "guest_count", "event_type"):
                if getattr(updated_brief, k) is None and det_updates.get(k) is not None:
                    updated_brief = _merge_brief(updated_brief, {k: det_updates[k]})

            missing = compute_missing_required(updated_brief)
            reply = str(raw.get("reply") or "").strip() or _fallback_reply(detected_lang, missing)
            resp_lang = raw.get("detected_language")
            if resp_lang not in ("en", "hi", "mr", "hinglish"):
                resp_lang = detected_lang
            assumptions = [str(a) for a in (raw.get("assumptions") or []) if a]
            for da in det_assumptions:
                if da not in assumptions:
                    assumptions.append(da)

            return ConverseResponse(
                reply=reply,
                detected_language=resp_lang,
                updated_brief=updated_brief,
                missing_required=missing,
                assumptions=assumptions,
                ready_to_generate=len(missing) == 0,
                used_ai=True,
            )
        except Exception as exc:
            logger.warning("Conversational planner Groq call failed (%s); using deterministic parser.", type(exc).__name__)
            fallback_reason = f"Groq unavailable ({type(exc).__name__}); deterministic extractor used."
    else:
        fallback_reason = "Groq API key not configured; deterministic extractor used."

    det_updates, assumptions = _deterministic_extract_updates(req.message, req.current_brief)
    updated_brief = _merge_brief(req.current_brief, det_updates)
    missing = compute_missing_required(updated_brief)
    return ConverseResponse(
        reply=_fallback_reply(detected_lang, missing),
        detected_language=detected_lang,  # type: ignore[arg-type]
        updated_brief=updated_brief,
        missing_required=missing,
        assumptions=assumptions,
        ready_to_generate=len(missing) == 0,
        used_ai=False,
        fallback_reason=fallback_reason,
    )
