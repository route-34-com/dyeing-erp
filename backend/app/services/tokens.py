import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import Connection

from app.auth.passwords import token_hash
from app.core.errors import HttpError
from app.db.rows import execute, one, run

LIFETIME = {"invite": timedelta(days=7), "reset": timedelta(hours=1)}
EXPIRED = "This link has expired or was already used. Ask for a new one."


def now() -> datetime:
    return datetime.now(timezone.utc)


def issue(conn: Connection, person_id: int, kind: str, created_by: int | None) -> str:
    """Make a single-use link token, voiding older unused ones of the same kind."""
    execute(conn, "DELETE FROM auth_tokens WHERE person_id = ? AND kind = ? AND used_at IS NULL", (person_id, kind))
    token = secrets.token_urlsafe(32)
    run(conn, "INSERT INTO auth_tokens (person_id, kind, token_hash, expires_at, created_by) VALUES (?, ?, ?, ?, ?)",
        (person_id, kind, token_hash(token), now() + LIFETIME[kind], created_by))
    return token


def peek(conn: Connection, token, kind: str) -> dict | None:
    """Return the token's person while the token is unused and not expired."""
    return one(conn, "SELECT t.id AS token_id, p.id, p.name, p.email, p.role, p.status FROM auth_tokens t "
                     "JOIN people p ON p.id = t.person_id "
                     "WHERE t.token_hash = ? AND t.kind = ? AND t.used_at IS NULL AND t.expires_at > ?",
               (token_hash(str(token or "")), kind, now()))


def consume(conn: Connection, token, kind: str) -> dict:
    """Use a token once and return its person, or refuse an expired or used one."""
    found = peek(conn, token, kind)
    if not found:
        raise HttpError(400, EXPIRED)
    execute(conn, "UPDATE auth_tokens SET used_at = ? WHERE id = ?", (now(), found["token_id"]))
    return found
