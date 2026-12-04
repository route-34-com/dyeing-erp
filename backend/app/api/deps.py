from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy import Connection

from app.auth.sessions import client_ip, session_person
from app.core.database import get_conn
from app.core.errors import HttpError

Conn = Annotated[Connection, Depends(get_conn)]


def current_person(request: Request, conn: Conn) -> dict:
    """Return the signed-in person or answer 401."""
    person = session_person(conn, request)
    if not person:
        raise HttpError(401, "Please sign in")
    person["ip"] = client_ip(request)
    return person


CurrentPerson = Annotated[dict, Depends(current_person)]


def manager(person: CurrentPerson) -> dict:
    """Return the signed-in person when they are the manager, else answer 403."""
    if person["role"] != "manager":
        raise HttpError(403, "Only the manager can do this")
    return person


Manager = Annotated[dict, Depends(manager)]
