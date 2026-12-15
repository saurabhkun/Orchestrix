"""Database setup for Orchestrix AI."""
import os
import threading
from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker
from app.config import settings


def normalize_database_url(database_url: str) -> str:
    """Select the installed PostgreSQL driver while preserving SQLite URLs."""
    if database_url.startswith("postgres://"):
        return database_url.replace("postgres://", "postgresql+psycopg://", 1)
    if database_url.startswith("postgresql://"):
        return database_url.replace("postgresql://", "postgresql+psycopg://", 1)
    return database_url


def resolve_runtime_database_url(database_url: str, *, is_vercel: bool = False) -> str:
    """Use /tmp SQLite fallback on Vercel's read-only filesystem when no DATABASE_URL is configured."""
    if is_vercel and database_url == "sqlite:///./orchestrix.db":
        return "sqlite:////tmp/orchestrix.db"
    return normalize_database_url(database_url)


DATABASE_URL = resolve_runtime_database_url(
    settings.database_url,
    is_vercel=bool(os.environ.get("VERCEL")),
)

engine_kwargs = (
    {"connect_args": {"check_same_thread": False}}
    if DATABASE_URL.startswith("sqlite")
    else {"pool_pre_ping": True}
)

engine = create_engine(DATABASE_URL, **engine_kwargs)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

_init_lock = threading.Lock()
_db_initialized = False


def get_db():
    """Dependency to get a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """Initialize tables for development, SQLite tests, and cold serverless starts."""
    global _db_initialized
    from app.models import user, event, budget, task, vendor, plan, event_day, creative_studio, customer_experience  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _db_initialized = True


def ensure_db_initialized():
    """Idempotent once-per-process initializer safe for serverless requests."""
    if _db_initialized:
        return
    with _init_lock:
        if not _db_initialized:
            init_db()
