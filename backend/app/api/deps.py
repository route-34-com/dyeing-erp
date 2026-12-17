from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import Connection

from app.auth.sessions import client_ip, session_person
from app.core.database import get_conn
from app.core.errors import HttpError
from app.services.permissions import can

Conn = Annotated[Connection, Depends(get_conn, scope="function")]


def current_person(request: Request, conn: Conn) -> dict:
    """Return the signed-in person or answer 401."""
    person = session_person(conn, request)
    if not person:
        raise HttpError(401, "Please sign in")
    person["ip"] = client_ip(request)
    return person


CurrentPerson = Annotated[dict, Depends(current_person)]


def require(permission: str):
    """Build a dependency that returns the signed-in person when their role has a permission, else 403."""

    def check(person: CurrentPerson) -> dict:
        if not can(person["role"], permission):
            raise HttpError(403, "Your team doesn't have access to this")
        return person

    return Depends(check)


def allowed(permission: str):
    return Annotated[dict, require(permission)]
