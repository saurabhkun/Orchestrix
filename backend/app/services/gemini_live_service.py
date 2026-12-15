"""Gemini Live API ephemeral token provisioning and tool configuration."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import logging
from typing import Any, Dict, List

from app.config import settings
from app.schemas.conversational_planner import ConversationEventBrief

logger = logging.getLogger(__name__)

GEMINI_LIVE_WS_URL = (
    "wss://generativelanguage.googleapis.com/ws/"
    "google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained"
)
LIVE_TOKEN_TTL_MINUTES = 15
NEW_SESSION_TTL_MINUTES = 2


class GeminiLiveError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _brief_tool_declarations() -> List[Dict[str, Any]]:
    return [
        {
            "function_declarations": [
                {
                    "name": "update_event_brief",
                    "description": (
                        "Update the live structured Orchestrix event brief whenever the user shares "
                        "or corrects event details in English, Hindi, Marathi, or Hinglish."
                    ),
                    "parameters": {
                        "type": "OBJECT",
                        "properties": {
                            "name": {"type": "STRING", "description": "Short title for the event"},
                            "event_type": {
                                "type": "STRING",
                                "description": "One of wedding, birthday, college_fest, community, corporate, other",
                            },
                            "event_date": {"type": "STRING", "description": "Target date in YYYY-MM-DD format"},
                            "location": {"type": "STRING", "description": "City or venue neighborhood"},
                            "guest_count": {"type": "INTEGER", "description": "Expected guest headcount"},
                            "total_budget": {"type": "NUMBER", "description": "Total budget ceiling in INR"},
                            "description": {"type": "STRING", "description": "Concise 1-sentence event scope"},
                            "preferences": {"type": "STRING", "description": "Key constraints, dietary, music, curfew notes"},
                        },
                    },
                },
                {
                    "name": "suggest_plan_generation",
                    "description": (
                        "Call this once all 6 required event brief fields (name, event_type, event_date, "
                        "location, guest_count, total_budget) are confirmed and the user is ready to generate the 3-agent plan."
                    ),
                    "parameters": {
                        "type": "OBJECT",
                        "properties": {
                            "summary": {"type": "STRING", "description": "Short confirmation summary in the user's language"},
                        },
                        "required": ["summary"],
                    },
                },
            ]
        }
    ]


def build_live_system_instruction(current_brief: ConversationEventBrief, preferred_language: str) -> str:
    today_iso = datetime.now(timezone.utc).date().isoformat()
    lang_note = (
        f"Prefer responding in {preferred_language}."
        if preferred_language != "auto"
        else "Detect and naturally mirror the user's language across English, Hindi, Marathi, or Hinglish."
    )
    return (
        "You are Orchestrix AI's real-time voice event planner. "
        f"Today's date is {today_iso}. {lang_note} "
        "Hold a natural, concise spoken conversation to understand the user's event requirements. "
        "Ask only one short follow-up question at a time for missing details "
        "(event_type, location, event_date, guest_count, total_budget, name). "
        "Never re-ask for information already captured in the brief. "
        "Convert Indian budget terms like 5 lakh to 500000 INR. "
        "Whenever you hear new or corrected details, immediately call update_event_brief with canonical values. "
        "Never invent numbers or claim the plan is saved to the database until the user clicks Accept and save plan.\n"
        f"Current brief snapshot: {json.dumps(current_brief.model_dump(mode='json'), ensure_ascii=False)}"
    )


def _create_ephemeral_auth_token(model_name: str, system_instruction: str, tools: List[Dict[str, Any]], expire_at: datetime, new_session_expire_at: datetime) -> str:
    from google import genai
    from google.genai import types

    client = genai.Client(
        api_key=(settings.gemini_api_key or "").strip(),
        http_options={"api_version": "v1alpha"},
    )
    token_obj = client.auth_tokens.create(
        config=types.CreateAuthTokenConfig(
            uses=1,
            expire_time=expire_at,
            new_session_expire_time=new_session_expire_at,
            live_connect_constraints=types.LiveConnectConstraints(
                model=f"models/{model_name}",
                config=types.LiveConnectConfig(
                    response_modalities=["AUDIO"],
                    system_instruction=system_instruction,
                    tools=tools,
                    input_audio_transcription=types.AudioTranscriptionConfig(),
                    output_audio_transcription=types.AudioTranscriptionConfig(),
                    realtime_input_config=types.RealtimeInputConfig(
                        automatic_activity_detection=types.AutomaticActivityDetection(
                            silence_duration_ms=550,
                            prefix_padding_ms=120,
                        )
                    ),
                    thinking_config=types.ThinkingConfig(thinking_budget=0),
                ),
            ),
        )
    )
    return token_obj.name


def provision_live_token(current_brief: ConversationEventBrief, preferred_language: str = "auto") -> Dict[str, Any]:
    """Mint a single-use, session-constrained Gemini Live ephemeral token."""
    if not settings.has_gemini_api_key:
        raise GeminiLiveError(
            "Gemini Live voice is unavailable because GEMINI_API_KEY is not configured on the server.",
            status_code=503,
        )

    now = datetime.now(timezone.utc)
    expire_at = now + timedelta(minutes=LIVE_TOKEN_TTL_MINUTES)
    new_session_expire_at = now + timedelta(minutes=NEW_SESSION_TTL_MINUTES)

    model_name = (settings.gemini_live_model or "gemini-2.5-flash-native-audio-preview-12-2025").strip()
    if model_name.startswith("models/"):
        model_name = model_name[len("models/"):]

    tools = _brief_tool_declarations()
    system_instruction = build_live_system_instruction(current_brief, preferred_language)

    try:
        token_name = _create_ephemeral_auth_token(
            model_name=model_name,
            system_instruction=system_instruction,
            tools=tools,
            expire_at=expire_at,
            new_session_expire_at=new_session_expire_at,
        )
    except Exception as exc:
        logger.warning("Failed to provision Gemini Live ephemeral token (%s).", type(exc).__name__)
        raise GeminiLiveError(
            "Could not start a Gemini Live voice session right now. You can continue by typing below.",
            status_code=503,
        ) from None

    if not token_name:
        raise GeminiLiveError("Gemini returned an empty session token.", status_code=502)

    return {
        "token": token_name,
        "model": f"models/{model_name}",
        "ws_url": GEMINI_LIVE_WS_URL,
        "expires_at": expire_at.isoformat(),
        "tools": tools,
        "system_instruction": system_instruction,
    }
