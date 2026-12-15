import re
import secrets
from datetime import datetime, timezone

from sqlalchemy import Connection

from app.auth.passwords import check_new_user, check_password, hash_password
from app.auth.sessions import revoke_sessions
from app.core.config import get_settings
from app.core.errors import HttpError
from app.db.rows import execute, one, rows, scalar
from app.flow import ROLES
from app.services import tokens
from app.services.audit import record, record_refused
from app.services.permissions import access_lines
from app.services.email_templates import invite_email, reset_email
from app.services.mailer import MailError, email_status, send_mail

EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
LAST_MANAGER = "Keep at least one active manager. Make someone else manager first."
FORGOT_ANSWER = "If that email belongs to an account, a link to reset the password is on its way."
NO_EMAIL_RESET = "Password reset by email is not set up here. Ask the manager to send you a reset link."
NOT_SENT = "The email could not be sent. Copy the link and send it yourself."
LIST_COLUMNS = "id, name, email, username, role, status, created_at, last_login_at"


def clean_email(value) -> str:
    email = str(value or "").strip().lower()
    if not EMAIL.fullmatch(email):
        raise HttpError(400, "Enter a valid email address")
    return email


def check_role(value) -> str:
    role = str(value or "")
    if role not in ROLES:
        raise HttpError(400, "Pick a team")
    return role


def get_person(conn: Connection, person_id: int) -> dict:
    person = one(conn, f"SELECT {LIST_COLUMNS} FROM people WHERE id = ? AND active", (person_id,))
    if not person:
        raise HttpError(404, "Not found")
    return person


def by_email(conn: Connection, email: str) -> dict | None:
    return one(conn, f"SELECT {LIST_COLUMNS} FROM people WHERE lower(email) = ? AND active", (email,))


def list_people(conn: Connection) -> list[dict]:
    return rows(conn, f"SELECT {LIST_COLUMNS} FROM people WHERE active ORDER BY status = 'invited', name, id")


def email_ready() -> bool:
    return bool(get_settings().app_url and email_status()["configured"])


def link(kind: str, token: str, base_url: str) -> str:
    """Build the invite or reset link with the token after # so it never reaches server logs."""
    return f"{(get_settings().app_url or base_url).rstrip('/')}/{kind}#t={token}"


def deliver(email: str | None, message: tuple[str, str, str], url: str) -> dict:
    """Email a link; return the link itself when it could not be emailed."""
    if email:
        try:
            if send_mail(email, *message):
                return {"emailed": True}
        except MailError:
            return {"emailed": False, "link": url, "warning": NOT_SENT}
    return {"emailed": False, "link": url}


def assert_manager_remains(conn: Connection, person_id: int) -> None:
    others = scalar(conn, "SELECT COUNT(*) FROM people WHERE role = 'manager' AND status = 'active' AND active "
                          "AND id != ?", (person_id,))
    if not others:
        raise HttpError(400, LAST_MANAGER)


def send_invite(conn: Connection, person: dict, actor: dict, base_url: str) -> dict:
    url = link("invite", tokens.issue(conn, person["id"], "invite", actor["id"]), base_url)
    message = invite_email(person["name"], actor["name"], person["role"], url, access_lines(person["role"]))
    return deliver(person["email"], message, url)


def invite(conn: Connection, body: dict, actor: dict, base_url: str) -> dict:
    """Add a person by email with a team and send them an invitation."""
    email = clean_email(body.get("email"))
    role = check_role(body.get("role"))
    name = str(body.get("name") or "").strip() or email.split("@")[0]
    if by_email(conn, email):
        raise HttpError(400, f"{email} already has an account")
    person_id = scalar(conn, "INSERT INTO people (name, role, email, username, status, password_hash, created_at) "
                             "VALUES (?, ?, ?, ?, 'invited', '!', ?) RETURNING id",
                       (name, role, email, f"invited-{secrets.token_hex(4)}", datetime.now(timezone.utc)))
    result = send_invite(conn, get_person(conn, person_id), actor, base_url)
    record(conn, actor, "user.invite", "person", person_id, name,
           {"email": email, "team": ROLES[role], "emailed": result["emailed"]}, actor.get("ip", ""))
    return {"id": person_id, **result}


def resend(conn: Connection, person_id: int, actor: dict, base_url: str) -> dict:
    person = get_person(conn, person_id)
    if person["status"] != "invited":
        raise HttpError(400, "This person has already set up their account")
    result = send_invite(conn, person, actor, base_url)
    record(conn, actor, "user.invite_resent", "person", person_id, person["name"],
           {"email": person["email"], "emailed": result["emailed"]}, actor.get("ip", ""))
    return result


def reset_link(conn: Connection, person_id: int, actor: dict, base_url: str) -> dict:
    person = get_person(conn, person_id)
    if person["status"] != "active":
        raise HttpError(400, "Only active accounts can reset their password")
    url = link("reset", tokens.issue(conn, person_id, "reset", actor["id"]), base_url)
    result = deliver(person["email"], reset_email(url), url)
    record(conn, actor, "user.reset_link", "person", person_id, person["name"], {"emailed": result["emailed"]},
           actor.get("ip", ""))
    return result


def change(conn: Connection, person_id: int, body: dict, actor: dict) -> None:
    """Change name, email, team or status; a new team or status signs the person out everywhere."""
    person = get_person(conn, person_id)
    changes: dict = {}
    if "name" in body and str(body["name"] or "").strip() and body["name"].strip() != person["name"]:
        changes["name"] = body["name"].strip()
    if body.get("email") and clean_email(body["email"]) != (person["email"] or ""):
        email = clean_email(body["email"])
        if by_email(conn, email):
            raise HttpError(400, f"{email} already has an account")
        changes["email"] = email
    if body.get("role") and body["role"] != person["role"]:
        changes["role"] = check_role(body["role"])
    if body.get("status") and body["status"] != person["status"]:
        if body["status"] not in ("active", "disabled") or person["status"] == "invited":
            raise HttpError(400, "An account can be switched on or off once the person has joined")
        changes["status"] = body["status"]
    if person["role"] == "manager" and person["status"] == "active" and (
            changes.get("role", "manager") != "manager" or changes.get("status", "active") != "active"):
        assert_manager_remains(conn, person_id)
    if not changes:
        return
    execute(conn, f"UPDATE people SET {', '.join(f'{k} = ?' for k in changes)} WHERE id = ?",
            (*changes.values(), person_id))
    if "role" in changes or "status" in changes:
        revoke_sessions(conn, person_id)
    shown = {k: {"from": ROLES.get(person[k], person[k]) if k == "role" else person[k],
                 "to": ROLES.get(v, v) if k == "role" else v} for k, v in changes.items()}
    record(conn, actor, "user.change", "person", person_id, person["name"], shown, actor.get("ip", ""))


def remove(conn: Connection, person_id: int, actor: dict) -> None:
    """Remove a person; one with lot history is hidden so their timeline names stay."""
    if person_id == actor["id"]:
        raise HttpError(400, "You can't remove yourself. Ask another manager to do it.")
    person = get_person(conn, person_id)
    if person["role"] == "manager" and person["status"] == "active":
        assert_manager_remains(conn, person_id)
    used = scalar(conn, "SELECT COUNT(*) FROM steps WHERE started_by = ? OR finished_by = ?", (person_id, person_id))
    execute(conn, "DELETE FROM auth_tokens WHERE person_id = ?", (person_id,))
    if used:
        execute(conn, "UPDATE people SET active = ?, status = 'disabled', email = NULL, username = NULL, "
                      "session_version = session_version + 1 WHERE id = ?", (False, person_id))
    else:
        execute(conn, "DELETE FROM people WHERE id = ?", (person_id,))
    record(conn, actor, "user.remove", "person", person_id, person["name"],
           {"email": person["email"], "team": ROLES[person["role"]], "kept_for_history": bool(used)},
           actor.get("ip", ""))


def invite_details(conn: Connection, token, ip: str = "") -> dict:
    found = tokens.peek(conn, token, "invite")
    if not found:
        record_refused(None, "user.invite_link_invalid", None, None, "", {}, ip)
        raise HttpError(400, tokens.EXPIRED)
    record(conn, None, "user.invite_opened", "person", found["id"], found["name"], {"email": found["email"]}, ip)
    return {"email": found["email"], "name": found["name"], "role": found["role"], "team": ROLES[found["role"]],
            "access": access_lines(found["role"])}


def accept_invite(conn: Connection, body: dict, ip: str) -> dict:
    """Finish an invited account: choose a username and password."""
    found = tokens.peek(conn, body.get("token"), "invite")
    if not found:
        raise HttpError(400, tokens.EXPIRED)
    username = str(body.get("username") or "").strip().lower()
    password = str(body.get("password") or "")
    problem = check_new_user(username, password)
    if problem:
        raise HttpError(400, problem)
    if scalar(conn, "SELECT COUNT(*) FROM people WHERE lower(username) = ? AND id != ?", (username, found["id"])):
        raise HttpError(400, f"{username} is taken. Pick another username.")
    person = tokens.consume(conn, body.get("token"), "invite")
    execute(conn, "UPDATE people SET username = ?, status = 'active', password_hash = ? WHERE id = ?",
            (username, hash_password(password), person["id"]))
    record(conn, person["id"], "user.joined", "person", person["id"], person["name"], {"username": username}, ip)
    return get_person(conn, person["id"])


def forgot_password(conn: Connection, email_value, ip: str) -> str:
    """Email a reset link when the address belongs to an active account; the answer never says which."""
    email = str(email_value or "").strip().lower()
    if not email_ready():
        record(conn, None, "user.reset_requested", None, None, email, {"email": email, "email_set_up": False}, ip)
        return NO_EMAIL_RESET
    person = by_email(conn, email) if EMAIL.fullmatch(email) else None
    if person and person["status"] == "active":
        url = link("reset", tokens.issue(conn, person["id"], "reset", None), get_settings().app_url)
        sent = deliver(person["email"], reset_email(url), url)["emailed"]
        record(conn, person["id"], "user.reset_requested", "person", person["id"], person["name"],
               {"email": email, "emailed": sent}, ip)
    else:
        record(conn, None, "user.reset_requested", None, None, email, {"email": email, "account": False}, ip)
    return FORGOT_ANSWER


def reset_password(conn: Connection, body: dict, ip: str) -> None:
    """Set a new password from a reset link and sign that person out everywhere."""
    found = tokens.peek(conn, body.get("token"), "reset")
    if not found:
        raise HttpError(400, tokens.EXPIRED)
    problem = check_password(body.get("password"))
    if problem:
        raise HttpError(400, problem)
    tokens.consume(conn, body.get("token"), "reset")
    execute(conn, "UPDATE people SET password_hash = ? WHERE id = ?", (hash_password(body["password"]), found["id"]))
    revoke_sessions(conn, found["id"])
    record(conn, found["id"], "user.reset_done", "person", found["id"], found["name"], {}, ip)


def ensure_admin(conn: Connection) -> None:
    """Create the manager account named by ADMIN_EMAIL / ADMIN_PASSWORD when it does not exist yet."""
    s = get_settings()
    if not (s.admin_email and s.admin_password):
        return
    email = clean_email(s.admin_email)
    if one(conn, "SELECT id FROM people WHERE lower(email) = ?", (email,)):
        return
    username = email.split("@")[0]
    if scalar(conn, "SELECT COUNT(*) FROM people WHERE lower(username) = ?", (username,)):
        username = f"{username}-{secrets.token_hex(2)}"
    person_id = scalar(conn, "INSERT INTO people (name, role, email, username, status, password_hash, created_at) "
                             "VALUES (?, 'manager', ?, ?, 'active', ?, ?) RETURNING id",
                       (s.admin_name or "Route34", email, username, hash_password(s.admin_password),
                        datetime.now(timezone.utc)))
    record(conn, None, "user.admin_created", "person", person_id, s.admin_name or "Route34", {"email": email})
