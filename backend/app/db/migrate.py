from alembic import command
from alembic.config import Config
from sqlalchemy import Engine

from app.core.config import BACKEND_DIR
from app.core.database import schema_name
from app.db.rows import run


def alembic_config() -> Config:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    return config


def migrate(engine: Engine) -> None:
    """Create the schema if needed and bring it to the latest revision."""
    with engine.connect() as conn, conn.begin():
        if engine.dialect.name != "sqlite":
            run(conn, f"CREATE SCHEMA IF NOT EXISTS {schema_name()}")
        config = alembic_config()
        config.attributes["connection"] = conn
        command.upgrade(config, "head")


def prepare(engine: Engine) -> None:
    """Bring the schema up to date and make sure the configured manager account exists."""
    from app.services.access import ensure_admin

    migrate(engine)
    with engine.connect() as conn, conn.begin():
        ensure_admin(conn)
