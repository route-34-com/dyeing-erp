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


def record_refused(*entry) -> None:
    """Write an entry in its own transaction, so it stays when the request is then refused and rolled back."""
    from app.core.database import write_transaction

    with write_transaction() as conn:
        record(conn, *entry)


def record_denied(request, message: str) -> None:
    """Log a refused attempt (another team's lot, a manager page, a write while signed out)."""
    from app.auth.sessions import client_ip, session_person
    from app.core.database import write_transaction

    with write_transaction() as conn:
        person = session_person(conn, request)
        record(conn, person, "access.denied", None, None, request.url.path,
               {"method": request.method, "path": request.url.path, "reason": message}, client_ip(request))


GROUPS = {"access": ["access.%"], "auth": ["auth.%"], "user": ["user.%"], "lot": ["lot.%"], "setting": ["stage.%", "email.%"],
          "office": ["order.%", "inward.%", "lab.%", "recipe.%", "list.%"]}


def list_entries(conn: Connection, query: dict) -> dict:
    """Return audit entries newest first, filtered by person, group, text and dates, paged by id."""
    from datetime import date, timedelta

    from app.core.clock import ist_day_start
    from app.db.rows import rows

    where, params = [], []
    if str(query.get("person") or "").isdigit():
        where.append("person_id = ?")
        params.append(int(query["person"]))
    if query.get("group") in GROUPS:
        likes = GROUPS[query["group"]]
        where.append("(" + " OR ".join("action LIKE ?" for _ in likes) + ")")
        params.extend(likes)
    if query.get("q"):
        text = f"%{str(query['q']).strip().lower()}%"
        where.append("(lower(label) LIKE ? OR lower(person_name) LIKE ? OR lower(action) LIKE ? OR lower(details) LIKE ?)")
        params.extend([text] * 4)
    for key, op, extra in (("from", ">=", 0), ("to", "<", 1)):
        try:
            day = date.fromisoformat(str(query.get(key) or ""))
        except ValueError:
            continue
        where.append(f"at {op} ?")
        params.append(ist_day_start(day) + timedelta(days=extra))
    if str(query.get("before") or "").isdigit():
        where.append("id < ?")
        params.append(int(query["before"]))
    limit = min(max(int(query.get("limit") or 50), 1), 200)
    sql_where = ("WHERE " + " AND ".join(where)) if where else ""
    found = rows(conn, f"SELECT id, at, person_id, person_name, action, entity, entity_id, label, details, ip "
                       f"FROM audit_log {sql_where} ORDER BY id DESC LIMIT ?", (*params, limit + 1))
    for entry in found:
        entry["details"] = json.loads(entry["details"] or "{}")
    more = len(found) > limit
    entries = found[:limit]
    return {"entries": entries, "next": entries[-1]["id"] if more else None}
