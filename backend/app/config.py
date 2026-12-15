"""Orchestrix AI backend configuration."""
import os
from typing import List
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Legacy Gemini key — kept so existing .env files without it don't error
    gemini_api_key: str = ""

    # Groq
    groq_api_key: str = ""
    groq_model: str = "meta-llama/llama-4-scout-17b-16e-instruct"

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

    # Cookie security settings
    cookie_secure: bool = False  # Set to True in production (HTTPS)
    cookie_samesite: str = "lax"  # "lax" for same-site / local, "none" for cross-site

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
