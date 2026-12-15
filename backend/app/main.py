"""
Orchestrix AI FastAPI application entry point.
"""
import logging
import os
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import DATABASE_URL, ensure_db_initialized, init_db
from app.api import auth, events, budget, tasks, vendors, replan, conversational_planner, event_day, creative_studio, customer_experience

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Orchestrix AI API",
    description="Orchestrix AI — Three Agents. One Flawless Event. An intelligent multi-agent event planning platform.",
    version="1.0.0",
    docs_url="/api/docs",
    redoc_url="/api/redoc",
)

# CORS — restricted to configured origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allow_headers=["*"],
)


@app.middleware("http")
async def _ensure_database_ready(request: Request, call_next):
    ensure_db_initialized()
    return await call_next(request)


# Include API routers
app.include_router(auth.router, prefix="/api/v1")
app.include_router(events.router, prefix="/api/v1")
app.include_router(budget.router, prefix="/api/v1")
app.include_router(tasks.router, prefix="/api/v1")
app.include_router(vendors.router, prefix="/api/v1")
app.include_router(vendors.search_router)
app.include_router(replan.router, prefix="/api/v1")
app.include_router(conversational_planner.router, prefix="/api/v1")
app.include_router(event_day.router, prefix="/api/v1")
app.include_router(creative_studio.router, prefix="/api/v1")
app.include_router(customer_experience.router, prefix="/api/v1")


@app.on_event("startup")
async def startup():
    """Initialize database on startup."""
    logger.info("Starting Orchestrix AI API server...")
    init_db()
    logger.info("Database initialized.")

    # Log AI status
    from app.services.groq_service import groq_service
    if groq_service.is_available:
        logger.info("Groq AI: ENABLED (model: %s)", settings.groq_model)
    else:
        logger.info("Groq AI: DISABLED (using template fallback mode)")


@app.get("/api/health")
def health_check():
    """Health check endpoint."""
    from app.services.groq_service import groq_service
    return {
        "status": "ok",
        "service": "Orchestrix AI API",
        "version": "1.0.0",
        "groq_available": groq_service.is_available,
        "ai_available": groq_service.is_available,
        "gemini_available": groq_service.is_available,
        "gemini_live_available": settings.has_gemini_api_key,
        "planforge": "active",
        "database": "postgresql" if DATABASE_URL.startswith("postgresql") else "sqlite",
        "deployment": "vercel" if os.environ.get("VERCEL") else "standard",
    }


@app.get("/")
def root():
    return {"message": "Orchestrix AI API — Three Agents. One Flawless Event."}
