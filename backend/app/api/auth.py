from datetime import datetime, timezone

from fastapi import APIRouter, Body, Request, Response
from fastapi.responses import JSONResponse

from app import flow
from app.api.deps import Conn, CurrentPerson
from app.auth.lockout import lockout
from app.auth.passwords import DUMMY_HASH, verify_password
from app.auth.sessions import client_ip, create_session, end_session, session_person
from app.core.config import get_settings
from app.core.errors import HttpError
from app.db.rows import execute, one
from app.services.audit import record
from app.services.permissions import access_lines, permissions_for, roles

router = APIRouter(prefix="/api")
DISABLED = "This account is switched off. Ask the manager to switch it back on."
INVITED = "Finish setting up your account from the invitation email first."
DEMO_PASSWORD = "demo1234"


def find_login(conn, name: str) -> dict | None:
    """Find an account by username or email, ignoring case."""
    return one(conn, "SELECT id, name, role, username, email, password_hash, status, active FROM people "
                     "WHERE lower(username) = ? OR lower(email) = ?", (name, name))


@router.post("/login", response_model=None)
def login(request: Request, response: Response, conn: Conn, body: dict = Body(...)):
    """Sign in with username or email and password."""
    name = str(body.get("username") or "").strip().lower()
    password = str(body.get("password") or "")
    ip = client_ip(request)
    if not get_settings().auth_required:
        return open_login(request, response, conn, name, ip)
    key = f"{name}|{ip}"
    minutes = lockout.minutes_left(key)
    if minutes:
        raise HttpError(429, f"Too many wrong attempts. Try again in {minutes} minute{'s' if minutes > 1 else ''}.")
    person = find_login(conn, name) if name else None
    ok = verify_password(password, person["password_hash"] if person else DUMMY_HASH) and person is not None
    if not ok:
        lockout.fail(key)
        record(conn, person, "auth.login_failed", "person", person["id"] if person else None, name,
               {"username": name}, ip)
        return JSONResponse({"error": "Wrong username or password"}, status_code=401)
    if person["status"] != "active" or not person["active"]:
        raise HttpError(401, INVITED if person["status"] == "invited" else DISABLED)
    lockout.clear(key)
    create_session(conn, request, response, person["id"])
    execute(conn, "UPDATE people SET last_login_at = ? WHERE id = ?", (datetime.now(timezone.utc), person["id"]))
    record(conn, person, "auth.login", "person", person["id"], person["name"], {}, ip)
    return {"id": person["id"], "name": person["name"], "role": person["role"]}


def open_login(request: Request, response: Response, conn, name: str, ip: str):
    """Sign-in checks are off: a matching username or email signs in as that person, anything else as the manager."""
    person = find_login(conn, name) if name else None
    if not person or person["status"] != "active" or not person["active"]:
        person = one(conn, "SELECT id, name, role FROM people WHERE role = 'manager' AND status = 'active' AND active "
                           "ORDER BY id LIMIT 1")
    if not person:
        raise HttpError(400, "No manager account exists yet")
    create_session(conn, request, response, person["id"])
    execute(conn, "UPDATE people SET last_login_at = ? WHERE id = ?", (datetime.now(timezone.utc), person["id"]))
    record(conn, person, "auth.login", "person", person["id"], person["name"], {"typed": name, "checks": "off"}, ip)
    return {"id": person["id"], "name": person["name"], "role": person["role"]}


@router.post("/logout")
def logout(request: Request, response: Response, conn: Conn):
    """Sign out of this browser, even when its sign-in is no longer valid."""
    person = session_person(conn, request)
    end_session(conn, request, response)
    if person:
        record(conn, person, "auth.logout", "person", person["id"], person["name"], {}, client_ip(request))
    return {"ok": True}


@router.get("/me")
def me(person: CurrentPerson):
    """Return the signed-in person with what their team may do."""
    return {**{k: v for k, v in person.items() if k != "ip"}, "permissions": permissions_for(person["role"]),
            "access": access_lines(person["role"])}


@router.get("/roles")
def all_roles():
    """Every team with its access, for the invite form and the invite page."""
    return roles()


@router.get("/meta")
def meta():
    """Tell the sign-in page whether it runs on the demo data, and which demo accounts exist."""
    demo = not get_settings().database_url.strip()
    accounts = [{"username": role, "team": flow.ROLES[role]} for role in flow.ROLES] if demo else []
    return {"demo": demo, "demo_password": DEMO_PASSWORD if demo else None, "demo_accounts": accounts,
            "auth_required": get_settings().auth_required}
