from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import APIRouter, Body, Request, Response

from app.api.deps import Conn
from app.auth.lockout import Lockout
from app.auth.sessions import client_ip, create_session
from app.core.errors import HttpError
from app.services import access, tokens

router = APIRouter(prefix="/api/auth")
throttle = Lockout()


def refuse_if_locked(key: str) -> None:
    """Answer 429 while a key is locked."""
    minutes = throttle.minutes_left(key)
    if minutes:
        raise HttpError(429, f"Too many tries. Try again in {minutes} minute{'s' if minutes > 1 else ''}.")


def slow_down(request: Request, action: str) -> None:
    """Refuse more than five tries of an action from one address in fifteen minutes."""
    key = f"{action}|{client_ip(request)}"
    refuse_if_locked(key)
    throttle.fail(key)


@contextmanager
def stop_guessing(request: Request, action: str) -> Iterator[None]:
    """Refuse an address after five invalid links in fifteen minutes; good links never count."""
    key = f"{action}|{client_ip(request)}"
    refuse_if_locked(key)
    try:
        yield
    except HttpError as exc:
        if exc.message == tokens.EXPIRED:
            throttle.fail(key)
        raise


@router.post("/invite")
def invite_details(request: Request, conn: Conn, body: dict = Body(...)):
    return access.invite_details(conn, body.get("token"), client_ip(request))


@router.post("/accept-invite")
def accept(request: Request, response: Response, conn: Conn, body: dict = Body(...)):
    with stop_guessing(request, "accept"):
        person = access.accept_invite(conn, body, client_ip(request))
    create_session(conn, request, response, person["id"])
    return {"id": person["id"], "name": person["name"], "role": person["role"]}


@router.post("/forgot-password")
def forgot(request: Request, conn: Conn, body: dict = Body(...)):
    slow_down(request, "forgot")
    return {"ok": True, "message": access.forgot_password(conn, body.get("email"), client_ip(request))}


@router.post("/reset-password")
def reset(request: Request, conn: Conn, body: dict = Body(...)):
    with stop_guessing(request, "reset"):
        access.reset_password(conn, body, client_ip(request))
    return {"ok": True}
