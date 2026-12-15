"""The lot workflow: each stage's form, moving a lot on, and the late/time sums the manager sees."""
import json

from sqlalchemy import Connection

from app.core.errors import HttpError
from app.core.values import iso_date, number
from app.db.dialect import Sql
from app.db.rows import marks, one, rows, run, scalar
from app.services.audit import record

ROLES = {
    "stores": "Stores", "lab": "Lab", "dyeing": "Dyeing", "finishing": "Finishing",
    "qc": "Quality check", "dispatch": "Dispatch", "manager": "Manager",
}

# What each role fills when it presses Done. Only its own stage's fields.
FORMS: dict[str, list[dict]] = {
    "inward": [
        {"key": "weighed_kg", "label": "Weighed (kg)", "type": "number", "required": True},
        {"key": "rolls", "label": "Rolls", "type": "number", "whole": True},
        {"key": "rack", "label": "Rack / place"},
    ],
    "lab": [
        {"key": "recipe_no", "label": "Recipe no.", "required": True},
        {"key": "shade", "label": "Shade", "type": "select", "required": True,
         "options": ["Matched first time", "Matched after correction"]},
        {"key": "dyes", "label": "Dyes & chemicals", "type": "textarea"},
    ],
    "dyeing": [
        {"key": "machine", "label": "Machine", "type": "select", "required": True,
         "options": ["Soft-flow 1", "Soft-flow 2", "Jet 1", "Jet 2", "Jigger 1"]},
        {"key": "program", "label": "Program / temperature"},
    ],
    "finishing": [
        {"key": "process", "label": "Process", "type": "select", "required": True,
         "options": ["Stenter", "Compactor", "Stenter + Compactor"]},
        {"key": "finished_m", "label": "Finished metres", "type": "number"},
    ],
    "qc": [
        {"key": "result", "label": "Result", "type": "select", "required": True, "options": ["Pass", "Fail"]},
        {"key": "reason", "label": "Reason (if fail)", "type": "textarea"},
    ],
    "dispatch": [
        {"key": "dc_no", "label": "DC no.", "required": True},
        {"key": "packed_kg", "label": "Packed (kg)", "type": "number", "required": True},
        {"key": "vehicle", "label": "Vehicle no."},
    ],
}

def hours_sql(q: Sql) -> str:
    """Hours a step has taken so far (still open) or took (finished)."""
    return q.hours(f"COALESCE(s.finished_at, {q.now})", "s.entered_at")


def open_step_sql(q: Sql) -> str:
    h = hours_sql(q)
    return f"""
SELECT l.id, l.lot_no, l.party, l.fabric, l.colour, l.grey_kg, l.rolls, l.due_date, l.redyes,
       s.id AS step_id, s.stage, s.entered_at, s.started_at, st.target_hours,
       p.name AS started_by_name,
       {q.round1(h)} AS hours,
       {h} > st.target_hours AS late
FROM lots l
JOIN steps s ON s.lot_id = l.id AND s.finished_at IS NULL
JOIN stages st ON st.key = s.stage
LEFT JOIN people p ON p.id = s.started_by
"""


def flags(items: list[dict]) -> list[dict]:
    """Make yes/no columns real booleans (SQLite gives 0 or 1)."""
    for item in items:
        if "late" in item:
            item["late"] = bool(item["late"])
    return items


def stages(conn: Connection) -> list[dict]:
    out = rows(conn, "SELECT key, name, role, position, target_hours FROM stages ORDER BY position")
    for s in out:
        s["fields"] = FORMS[s["key"]]
    return out


def enter(conn: Connection, lot_id: int, stage: str) -> None:
    run(conn, "INSERT INTO steps (lot_id, stage) VALUES (?, ?)", (lot_id, stage))
    run(conn, "UPDATE lots SET stage = ? WHERE id = ?", (stage, lot_id))


def create_lot(conn: Connection, body: dict, p: dict) -> int:
    if p["role"] not in ("stores", "manager"):
        raise HttpError(403, "Only Stores can register a new lot")
    for key, label in (("party", "Party"), ("fabric", "Fabric"), ("colour", "Colour")):
        if not str(body.get(key) or "").strip():
            raise HttpError(400, f"{label} is needed")
    kg = number(body.get("grey_kg") or 0, "Grey weight (kg)")
    if kg <= 0:
        raise HttpError(400, "Grey weight (kg) is needed")
    rolls = int(number(body["rolls"], "Rolls", whole=True)) if body.get("rolls") else None
    due_date = iso_date(body["due_date"], "Due date") if body.get("due_date") else None
    lot_no = str(body.get("lot_no") or "").strip() or next_lot_no(conn)
    lot_id = scalar(conn, "INSERT INTO lots (lot_no, party, fabric, colour, grey_kg, rolls, due_date) "
                          "VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id",
                    (lot_no, body["party"].strip(), body["fabric"].strip(), body["colour"].strip(), kg,
                     rolls, due_date))
    enter(conn, lot_id, "inward")
    record(conn, p, "lot.create", "lot", lot_id, lot_no,
           {"party": body["party"].strip(), "fabric": body["fabric"].strip(), "colour": body["colour"].strip(),
            "grey_kg": kg, "rolls": rolls, "due_date": due_date}, p.get("ip", ""))
    return lot_id


def next_lot_no(conn: Connection) -> str:
    numbers = [int(digits) for (no,) in run(conn, "SELECT lot_no FROM lots")
               if (digits := "".join(ch for ch in no if ch.isdigit()))]
    return f"L-{max(numbers, default=1000) + 1}"


def open_step(conn: Connection, lot_id: int) -> dict:
    step = one(conn, "SELECT s.id, s.stage, s.started_at, st.role, st.name AS stage_name, l.lot_no "
                     "FROM steps s JOIN stages st ON st.key = s.stage JOIN lots l ON l.id = s.lot_id "
                     "WHERE s.lot_id = ? AND s.finished_at IS NULL", (lot_id,))
    if not step:
        raise HttpError(400, "This lot is already dispatched")
    return step


def check_role(p: dict, step: dict) -> None:
    from app.services.permissions import can

    if not can(p["role"], "lots.work_any") and p["role"] != step["role"]:
        raise HttpError(403, f"This lot is with {ROLES[step['role']]} now")


def start(conn: Connection, lot_id: int, p: dict) -> None:
    step = open_step(conn, lot_id)
    check_role(p, step)
    if step["started_at"]:
        raise HttpError(400, "Already started")
    run(conn, f"UPDATE steps SET started_at = {Sql(conn).now}, started_by = ? WHERE id = ?", (p["id"], step["id"]))
    record(conn, p, "lot.start", "lot", lot_id, step["lot_no"], {"stage": step["stage_name"]}, p.get("ip", ""))


def finish(conn: Connection, lot_id: int, p: dict, data: dict, note: str = "") -> str:
    """Close the lot's open step and send it to the next stage. Returns where it went."""
    step = open_step(conn, lot_id)
    check_role(p, step)
    clean = {}
    for f in FORMS[step["stage"]]:
        value = str(data.get(f["key"]) or "").strip()
        if f.get("required") and not value:
            raise HttpError(400, f"{f['label']} is needed")
        if value and f.get("options") and value not in f["options"]:
            raise HttpError(400, f"{f['label']}: pick one of the choices")
        if value and f.get("type") == "number":
            number(value, f["label"], f.get("whole", False))
        if value:
            clean[f["key"]] = value
    result = "done"
    if step["stage"] == "qc":
        result = "pass" if clean["result"] == "Pass" else "fail"
        if result == "fail" and not clean.get("reason"):
            raise HttpError(400, "Say why it failed")
    q = Sql(conn)
    run(conn, f"UPDATE steps SET started_at = COALESCE(started_at, {q.now}), started_by = COALESCE(started_by, ?), "
              f"finished_at = {q.now}, finished_by = ?, result = ?, data = {q.json_param}, note = ? WHERE id = ?",
        (p["id"], p["id"], result, json_text(clean), note.strip(), step["id"]))
    if result == "fail":
        run(conn, "UPDATE lots SET redyes = redyes + 1 WHERE id = ?", (lot_id,))
        enter(conn, lot_id, "dyeing")
        nxt = "dyeing"
    else:
        nxt = scalar(conn, "SELECT key FROM stages WHERE position > (SELECT position FROM stages WHERE key = ?) "
                           "ORDER BY position LIMIT 1", (step["stage"],))
        if nxt:
            enter(conn, lot_id, nxt)
        else:
            run(conn, f"UPDATE lots SET stage = NULL, closed_at = {q.now} WHERE id = ?", (lot_id,))
            nxt = "dispatched"
    labels = {f["key"]: f["label"] for f in FORMS[step["stage"]]}
    record(conn, p, "lot.fail_qc" if result == "fail" else "lot.done", "lot", lot_id, step["lot_no"],
           {"stage": step["stage_name"], "entered": {labels[k]: v for k, v in clean.items()}, "note": note.strip(),
            "sent_to": stage_name(conn, nxt)}, p.get("ip", ""))
    return nxt


def stage_name(conn: Connection, key: str) -> str:
    """Return a stage's name, or 'Dispatched' once the lot has left."""
    return scalar(conn, "SELECT name FROM stages WHERE key = ?", (key,)) or "Dispatched"


def json_text(d: dict) -> str:
    return json.dumps(d, ensure_ascii=False)


def move(conn: Connection, lot_id: int, p: dict, stage: str, reason: str = "") -> None:
    """Manager drags a lot to another stage on the board: close its open step as 'moved' and open the new one."""
    step = open_step(conn, lot_id)
    from app.services.permissions import can

    if not can(p["role"], "lots.move"):
        raise HttpError(403, "Only the manager can move lots on the board")
    if not scalar(conn, "SELECT 1 FROM stages WHERE key = ?", (stage,)):
        raise HttpError(400, "No such stage")
    if stage == step["stage"]:
        raise HttpError(400, "The lot is already there")
    run(conn, f"UPDATE steps SET finished_at = {Sql(conn).now}, finished_by = ?, result = 'moved', note = ? WHERE id = ?",
        (p["id"], reason.strip(), step["id"]))
    enter(conn, lot_id, stage)
    record(conn, p, "lot.move", "lot", lot_id, step["lot_no"],
           {"from": step["stage_name"], "to": stage_name(conn, stage), "reason": reason.strip()}, p.get("ip", ""))


def todo(conn: Connection, role: str) -> dict:
    """A role's dashboard: waiting for them, in progress, and finished today."""
    stage_keys = [s["key"] for s in rows(conn, "SELECT key FROM stages WHERE role = ?", (role,))]
    if not stage_keys:
        raise HttpError(404, "No such role")
    q = Sql(conn)
    h = hours_sql(q)
    within = f"s.stage IN ({marks(stage_keys)})"
    open_rows = flags(rows(conn, open_step_sql(q) + f" WHERE {within} ORDER BY s.entered_at", stage_keys))
    done = flags(rows(conn, f"""
        SELECT l.id, l.lot_no, l.party, l.fabric, l.colour, l.grey_kg, s.finished_at, s.result, p.name AS by_name,
               {q.round1(h)} AS hours, {h} > st.target_hours AS late, st.target_hours
        FROM steps s JOIN lots l ON l.id = s.lot_id JOIN stages st ON st.key = s.stage
        LEFT JOIN people p ON p.id = s.finished_by
        WHERE {within} AND s.finished_at >= {q.today}
        ORDER BY s.finished_at DESC""", stage_keys))
    return {
        "waiting": [r for r in open_rows if not r["started_at"]],
        "in_progress": [r for r in open_rows if r["started_at"]],
        "done_today": done,
    }


def board(conn: Connection) -> dict:
    q = Sql(conn)
    lots = flags(rows(conn, open_step_sql(q) + " ORDER BY s.entered_at"))
    dispatched = rows(conn, "SELECT id, lot_no, party, colour, grey_kg, closed_at, redyes FROM lots "
                            f"WHERE stage IS NULL AND closed_at >= {q.days_ago} ORDER BY closed_at DESC", (7,))
    return {"lots": lots, "dispatched": dispatched}


def lot_detail(conn: Connection, lot_id: int) -> dict:
    lot = one(conn, "SELECT l.*, st.name AS stage_name FROM lots l LEFT JOIN stages st ON st.key = l.stage "
                    "WHERE l.id = ?", (lot_id,))
    if not lot:
        raise HttpError(404, "Lot not found")
    q = Sql(conn)
    h = hours_sql(q)
    wait = q.hours(f"COALESCE(s.started_at, {q.now})", "s.entered_at")
    lot["steps"] = flags(rows(conn, f"""
        SELECT s.id, s.stage, st.name AS stage_name, s.entered_at, s.started_at, s.finished_at, s.result, s.data,
               s.note, ps.name AS started_by, pf.name AS finished_by, st.target_hours,
               {q.round1(h)} AS hours, {h} > st.target_hours AS late, {q.round1(wait)} AS wait_hours
        FROM steps s JOIN stages st ON st.key = s.stage
        LEFT JOIN people ps ON ps.id = s.started_by LEFT JOIN people pf ON pf.id = s.finished_by
        WHERE s.lot_id = ? ORDER BY s.entered_at, s.id""", (lot_id,)))
    for step in lot["steps"]:
        if isinstance(step["data"], str):
            step["data"] = json.loads(step["data"] or "{}")
    return lot


def report(conn: Connection, days: int) -> dict:
    """Per stage: how many done, average hours, how many late, for the last N days."""
    q = Sql(conn)
    h = hours_sql(q)
    since = q.days_ago
    by_stage = rows(conn, f"""
        SELECT st.key, st.name, st.target_hours,
               COUNT(s.id) FILTER (WHERE s.finished_at IS NOT NULL) AS done,
               {q.round1(f"AVG({h}) FILTER (WHERE s.finished_at IS NOT NULL)")} AS avg_hours,
               COUNT(s.id) FILTER (WHERE s.finished_at IS NOT NULL AND {h} > st.target_hours) AS late,
               COUNT(s.id) FILTER (WHERE s.finished_at IS NULL) AS open_now,
               COUNT(s.id) FILTER (WHERE s.finished_at IS NULL AND {h} > st.target_hours) AS late_now
        FROM stages st LEFT JOIN steps s ON s.stage = st.key AND (s.finished_at IS NULL OR s.finished_at >= {since})
        GROUP BY st.key, st.name, st.target_hours, st.position ORDER BY st.position""", (days,))
    late_steps = rows(conn, f"""
        SELECT l.id AS lot_id, l.lot_no, l.party, st.name AS stage_name, s.started_at, s.finished_at,
               {q.round1(h)} AS hours, st.target_hours
        FROM steps s JOIN lots l ON l.id = s.lot_id JOIN stages st ON st.key = s.stage
        WHERE {h} > st.target_hours AND (s.finished_at IS NULL OR s.finished_at >= {since})
        ORDER BY s.finished_at DESC NULLS FIRST LIMIT 50""", (days,))
    redyes = rows(conn, f"""
        SELECT l.id AS lot_id, l.lot_no, l.party, l.colour, s.finished_at, {q.json_get('s.data', 'reason')} AS reason
        FROM steps s JOIN lots l ON l.id = s.lot_id
        WHERE s.result = 'fail' AND s.finished_at >= {since} ORDER BY s.finished_at DESC""", (days,))
    return {"by_stage": by_stage, "late_steps": late_steps, "redyes": redyes}
