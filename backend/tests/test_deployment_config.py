from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text
import yaml

from app.database import Base, normalize_database_url
from app.config import Settings

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent


def test_sqlite_database_url_is_preserved():
    database_url = "sqlite:///./aventra.db"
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
    assert service["name"] == "aventra-api"
    assert service["rootDir"] == "backend"
    assert service["healthCheckPath"] == "/api/health"
    assert "alembic upgrade head" in service["startCommand"]


def _run_alembic_upgrade(db_url: str, monkeypatch) -> None:
    from app.config import settings

    monkeypatch.setattr(settings, "database_url", db_url)

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    command.upgrade(cfg, "head")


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
        event_columns = {col["name"] for col in inspector.get_columns("events")}
        assert "user_id" in event_columns
    finally:
        engine.dispose()
