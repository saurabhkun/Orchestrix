import json
import importlib.util
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text
import yaml

from app.database import Base, normalize_database_url, resolve_runtime_database_url
from app.config import Settings

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent


def test_sqlite_database_url_is_preserved():
    database_url = "sqlite:///./orchestrix.db"
    assert normalize_database_url(database_url) == database_url


def test_postgres_database_urls_use_psycopg_and_preserve_parameters():
    assert normalize_database_url(
        "postgresql://host/db?sslmode=require"
    ) == "postgresql+psycopg://host/db?sslmode=require"
    assert normalize_database_url(
        "postgres://host/db"
    ) == "postgresql+psycopg://host/db"

    engine = create_engine(normalize_database_url("postgresql://host/db"))
    try:
        assert engine.dialect.name == "postgresql"
    finally:
        engine.dispose()


def test_cors_origins_accept_comma_separated_deployment_domains():
    settings = Settings(
        _env_file=None,
        cors_origins="https://frontend.test, https://preview.test/",
    )
    assert settings.allowed_cors_origins == [
        "https://frontend.test",
        "https://preview.test",
    ]


def test_render_yaml_defines_valid_single_web_service():
    render_config = yaml.safe_load((REPO_ROOT / "render.yaml").read_text(encoding="utf-8"))
    services = render_config["services"]
    assert isinstance(services, list)
    assert len(services) == 1
    service = services[0]
    assert service["type"] == "web"
    assert service["name"] == "orchestrix-api"
    assert service["rootDir"] == "backend"
    assert service["healthCheckPath"] == "/api/health"
    assert "alembic upgrade head" in service["startCommand"]


def _run_alembic_upgrade(db_url: str, monkeypatch) -> None:
    from app.config import settings

    monkeypatch.setattr(settings, "database_url", db_url)

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    command.upgrade(cfg, "head")


def test_alembic_upgrade_handles_percent_encoded_database_urls(tmp_path, monkeypatch):
    # 1. Verify ConfigParser interpolation escaping preserves percent-encoded Postgres URLs
    encoded_pg_url = "postgresql://user:p%40ss%25w0rd@db.example.com:5432/appdb?sslmode=require"
    normalized_pg_url = normalize_database_url(encoded_pg_url)
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("sqlalchemy.url", normalized_pg_url.replace("%", "%%"))
    assert cfg.get_main_option("sqlalchemy.url") == normalized_pg_url
    assert cfg.get_section(cfg.config_ini_section, {})["sqlalchemy.url"] == normalized_pg_url

    # 2. Run actual Alembic env.py upgrade on a SQLite path containing '%' characters
    db_file = tmp_path / "percent%40db%25test.db"
    db_url = f"sqlite:///{db_file.as_posix()}"
    _run_alembic_upgrade(db_url, monkeypatch)

    engine = create_engine(db_url)
    try:
        inspector = inspect(engine)
        assert {"users", "events", "replan_previews"}.issubset(set(inspector.get_table_names()))
    finally:
        engine.dispose()


def test_alembic_upgrade_succeeds_on_fresh_database(tmp_path, monkeypatch):
    db_file = tmp_path / "fresh.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    _run_alembic_upgrade(db_url, monkeypatch)

    engine = create_engine(db_url)
    try:
        inspector = inspect(engine)
        tables = set(inspector.get_table_names())
        assert {
            "users",
            "events",
            "budget_categories",
            "expenses",
            "tasks",
            "task_dependencies",
            "vendors",
            "plan_versions",
            "activity_records",
        }.issubset(tables)
        event_columns = {col["name"] for col in inspector.get_columns("events")}
        assert "user_id" in event_columns
    finally:
        engine.dispose()


def test_alembic_upgrade_is_idempotent_after_create_all(tmp_path, monkeypatch):
    db_file = tmp_path / "precreated.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    from app.models import user, event, budget, task, vendor, plan  # noqa: F401

    engine = create_engine(db_url)
    try:
        Base.metadata.create_all(bind=engine)
    finally:
        engine.dispose()

    _run_alembic_upgrade(db_url, monkeypatch)

    engine = create_engine(db_url)
    try:
        inspector = inspect(engine)
        assert "users" in inspector.get_table_names()
        assert "replan_previews" in inspector.get_table_names()
        event_columns = {col["name"] for col in inspector.get_columns("events")}
        assert "user_id" in event_columns
    finally:
        engine.dispose()


def test_alembic_upgrade_migrates_legacy_events_without_users(tmp_path, monkeypatch):
    db_file = tmp_path / "legacy.db"
    db_url = f"sqlite:///{db_file.as_posix()}"

    engine = create_engine(db_url)
    try:
        with engine.begin() as conn:
            conn.execute(
                text(
                    """
                    CREATE TABLE events (
                        id VARCHAR PRIMARY KEY,
                        name VARCHAR(255) NOT NULL,
                        event_type VARCHAR NOT NULL,
                        planning_mode VARCHAR NOT NULL DEFAULT 'ai',
                        event_date VARCHAR(20) NOT NULL,
                        location VARCHAR(500) NOT NULL,
                        guest_count INTEGER NOT NULL,
                        total_budget FLOAT NOT NULL,
                        status VARCHAR NOT NULL
                    )
                    """
                )
            )
    finally:
        engine.dispose()

    _run_alembic_upgrade(db_url, monkeypatch)

    engine = create_engine(db_url)
    try:
        inspector = inspect(engine)
        assert "users" in inspector.get_table_names()
        assert "replan_previews" in inspector.get_table_names()
        event_columns = {col["name"] for col in inspector.get_columns("events")}
        assert "user_id" in event_columns
    finally:
        engine.dispose()


def test_vercel_config_and_entrypoint_are_valid(monkeypatch):
    vercel_cfg = json.loads((REPO_ROOT / "vercel.json").read_text(encoding="utf-8"))
    assert vercel_cfg["outputDirectory"] == "frontend/dist"
    assert "npm run build" in vercel_cfg["buildCommand"]
    destinations = {r["source"]: r["destination"] for r in vercel_cfg["rewrites"]}
    assert destinations["/api/:path*"] == "/api/index.py"
    assert destinations["/((?!api/).*)"] == "/index.html"

    # Root requirements.txt must exist for Vercel Python builder
    req_text = (REPO_ROOT / "requirements.txt").read_text(encoding="utf-8")
    assert "fastapi" in req_text
    assert "sqlalchemy" in req_text
    assert "ortools" in req_text

    # api/index.py must expose the FastAPI `app` cleanly
    spec = importlib.util.spec_from_file_location("vercel_api_index", REPO_ROOT / "api" / "index.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert hasattr(module, "app")

    with TestClient(module.app) as client:
        resp = client.get("/api/health")
        assert resp.status_code == 200
        assert resp.json()["planforge"] == "active"


def test_vercel_runtime_database_and_cors_helpers(monkeypatch):
    # Read-only repo filesystem fallback to /tmp on Vercel if DATABASE_URL isn't overridden
    assert resolve_runtime_database_url("sqlite:///./orchestrix.db", is_vercel=True) == "sqlite:////tmp/orchestrix.db"
    assert (
        resolve_runtime_database_url("postgresql://user:pass@neon.tech/db?sslmode=require", is_vercel=True)
        == "postgresql+psycopg://user:pass@neon.tech/db?sslmode=require"
    )

    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_URL", "orchestrix-preview.vercel.app")
    monkeypatch.setenv("VERCEL_PROJECT_PRODUCTION_URL", "orchestrix.vercel.app")
    monkeypatch.delenv("COOKIE_SECURE", raising=False)

    s = Settings(_env_file=None)
    assert s.is_vercel is True
    assert s.effective_cookie_secure is True
    assert "https://orchestrix-preview.vercel.app" in s.allowed_cors_origins
    assert "https://orchestrix.vercel.app" in s.allowed_cors_origins
