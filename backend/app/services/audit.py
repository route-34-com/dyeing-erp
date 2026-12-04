"""The audit log: who did what, to which record, with what values, from where."""
import json

from sqlalchemy import Connection

from app.db.rows import run, scalar

SECRET_KEYS = ("password", "token", "password_hash", "smtp_password")


def scrub(details: dict | None) -> dict:
    """Drop secret-looking keys so they never reach the log."""
    return {k: v for k, v in (details or {}).items() if not any(s in k.lower() for s in SECRET_KEYS)}


def record(conn: Connection, person: dict | int | None, action: str, entity: str | None = None,
           entity_id: int | None = None, label: str = "", details: dict | None = None, ip: str = "") -> None:
    """Write one audit entry; person is the acting person (dict or id) or None for the system."""
    if isinstance(person, int):
        person_id = person
        name = scalar(conn, "SELECT name FROM people WHERE id = ?", (person,)) or ""
    else:
        person_id = person["id"] if person else None
        name = person["name"] if person else ""
    run(conn, "INSERT INTO audit_log (person_id, person_name, action, entity, entity_id, label, details, ip) "
              "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (person_id, name or "", action, entity, entity_id, label or "", json.dumps(scrub(details), ensure_ascii=False),
         ip or ""))
