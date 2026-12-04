import secrets
from datetime import datetime, timedelta, timezone
from functools import lru_cache

import jwt
from fastapi import Request, Response
from sqlalchemy import Connection

from app.core.config import get_settings
from app.db.rows import execute, one

SESSION_DAYS = 30
COOKIE = "dye_session"
ALGORITHM = "HS256"
PERSON_COLUMNS = "id, name, role, username, email, status, session_version"


def now() -> datetime:
    """Return the current UTC time."""
    return datetime.now(timezone.utc)


@lru_cache(maxsize=1)
def jwt_secret() -> str:
    """Return JWT_SECRET, else a random secret kept beside the working database (local and demo use)."""
    settings = get_settings()
    if settings.jwt_secret:
        return settings.jwt_secret
    path = settings.working_db.parent / ".jwt_secret"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(secrets.token_urlsafe(48), encoding="utf-8")
    return path.read_text(encoding="utf-8").strip()


def is_https(request: Request) -> bool:
    """Return whether the browser reached us over HTTPS."""
    if get_settings().cookie_secure:
        return True
    proto = request.headers.get("x-forwarded-proto", "").split(",")[0].strip()
    return (proto or request.url.scheme) == "https"


def client_ip(request: Request) -> str:
    """Return the caller's address, taking the first forwarded hop behind Vercel or a proxy."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded and get_settings().trust_proxy:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else ""


def set_cookie(request: Request, response: Response, value: str, max_age: int) -> None:
    """Write the sign-in cookie."""
    response.set_cookie(COOKIE, value, max_age=max_age, path="/", httponly=True, samesite="lax",
                        secure=is_https(request))


def create_session(conn: Connection, request: Request, response: Response, person_id: int) -> None:
    """Sign a 30-day JWT for the person and set it as the cookie."""
    version = one(conn, "SELECT session_version FROM people WHERE id = ?", (person_id,))["session_version"]
    issued = now()
    token = jwt.encode({"sub": str(person_id), "sv": version, "iat": issued,
                        "exp": issued + timedelta(days=SESSION_DAYS)}, jwt_secret(), algorithm=ALGORITHM)
    set_cookie(request, response, token, SESSION_DAYS * 86400)


def session_person(conn: Connection, request: Request) -> dict | None:
    """Return the active person named by a valid, unrevoked JWT cookie, or None."""
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    try:
        claims = jwt.decode(token, jwt_secret(), algorithms=[ALGORITHM], options={"require": ["sub", "exp", "sv"]})
        person_id = int(claims["sub"])
    except (jwt.PyJWTError, ValueError):
        return None
    person = one(conn, f"SELECT {PERSON_COLUMNS} FROM people WHERE id = ? AND status = 'active' AND active",
                 (person_id,))
    if not person or person.pop("session_version") != claims["sv"]:
        return None
    return person


def end_session(_: Connection, request: Request, response: Response) -> None:
    """Clear this browser's cookie."""
    set_cookie(request, response, "", 0)


def revoke_sessions(conn: Connection, person_id: int) -> None:
    """Sign a person out on every device."""
    execute(conn, "UPDATE people SET session_version = session_version + 1 WHERE id = ?", (person_id,))
