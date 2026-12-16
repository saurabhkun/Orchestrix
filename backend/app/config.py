"""Orchestrix AI backend configuration."""
import os
from typing import List
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Gemini Live API (real-time voice sessions & optional image fallback)
    gemini_api_key: str = ""
    gemini_live_model: str = "gemini-2.5-flash-native-audio-preview-12-2025"

    # Cloudflare Workers AI (Creative Studio image generation)
    cloudflare_account_id: str = ""
    cloudflare_api_token: str = ""
    cloudflare_image_model: str = "@cf/black-forest-labs/flux-1-schnell"

    # Groq
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"

    # Google Maps Platform (Places API New)
    google_maps_api_key: str = ""
    google_places_include_rating: bool = False

    database_url: str = "sqlite:///./orchestrix.db"
    cors_origins: str = "http://localhost:5173,http://localhost:3000"

    # JWT & Authentication
    jwt_secret_key: str = os.getenv("JWT_SECRET_KEY", "")
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440  # 24 hours
    password_reset_expire_minutes: int = 15

    # Transactional Email (Brevo HTTPS API)
    brevo_api_key: str = ""
    mail_from: str = ""
    frontend_url: str = "http://localhost:5173"

    # Admin moderation allowlist (comma-separated emails)
    admin_emails: str = ""

    def is_admin_email(self, email: str) -> bool:
        if not email or not self.admin_emails:
            return False
        allow = {e.strip().lower() for e in self.admin_emails.split(",") if e.strip()}
        return email.strip().lower() in allow

    # Cookie security settings
    cookie_secure: bool = False  # Set to True in production (HTTPS)
    cookie_samesite: str = "lax"  # "lax" for same-site / local, "none" for cross-site

    @property
    def has_gemini_api_key(self) -> bool:
        key = (self.gemini_api_key or "").strip()
        return bool(key and key != "your_gemini_api_key_here")

    @property
    def has_cloudflare_image_credentials(self) -> bool:
        acct = (self.cloudflare_account_id or "").strip()
        token = (self.cloudflare_api_token or "").strip()
        return bool(
            acct
            and token
            and acct != "your_cloudflare_account_id_here"
            and token != "your_cloudflare_api_token_here"
        )

    @property
    def is_vercel(self) -> bool:
        return bool(os.environ.get("VERCEL"))

    @property
    def effective_cookie_secure(self) -> bool:
        if "COOKIE_SECURE" in os.environ:
            return self.cookie_secure
        return self.cookie_secure or self.is_vercel

    @property
    def allowed_cors_origins(self) -> List[str]:
        origins = [
            origin.strip().rstrip("/")
            for origin in self.cors_origins.split(",")
            if origin.strip()
        ]
        for env_key in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
            host = os.environ.get(env_key, "").strip()
            if host:
                origin = host if host.startswith("http") else f"https://{host}"
                origin = origin.rstrip("/")
                if origin not in origins:
                    origins.append(origin)
        return origins

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"
        extra = "ignore"


settings = Settings()
