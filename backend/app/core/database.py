import re
from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import Request
from sqlalchemy import Connection, Engine, create_engine

from app.core.config import get_settings

_engine: Engine | None = None
READ_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
SCHEMA_NAME = re.compile(r"[a-z_][a-z0-9_]{0,62}")


def schema_name() -> str:
    """Return the Postgres schema holding the ERP's tables, refusing names that need quoting."""
    name = get_settings().db_schema
    if not SCHEMA_NAME.fullmatch(name):
        raise RuntimeError("DB_SCHEMA must be lower-case letters, digits or _")
    return name


def make_engine(url: str) -> Engine:
    """Create a Postgres engine whose connections work in the ERP's schema."""
    size = get_settings().db_pool_size
    return create_engine(url, pool_size=size, max_overflow=size, pool_pre_ping=True,
                         connect_args={"application_name": "dyeing_erp", "options": f"-c search_path={schema_name()}"})


def get_engine() -> Engine:
    """Return the engine for the configured database."""
    global _engine
    if _engine is None:
        _engine = make_engine(get_settings().db_url)
    return _engine


def reset_engine() -> None:
    """Close the current engine so the next call connects again with fresh settings."""
    global _engine
    if _engine is not None:
        _engine.dispose()
    _engine = None


@contextmanager
def write_transaction(engine: Engine | None = None) -> Iterator[Connection]:
    """Open a connection inside one transaction for scripts and background jobs."""
    with (engine or get_engine()).connect() as conn, conn.begin():
        yield conn


def get_conn(request: Request) -> Iterator[Connection]:
    """Yield a request's connection: reads run in autocommit, every write request is one transaction."""
    with get_engine().connect() as conn:
        if request.method in READ_METHODS:
            yield conn.execution_options(isolation_level="AUTOCOMMIT")
            return
        with conn.begin():
            yield conn
