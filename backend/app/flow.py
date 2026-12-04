"""The lot workflow: each stage's form, moving a lot on, and the late/time sums the manager sees."""
import json

from sqlalchemy import Connection

from app.core.errors import HttpError
from app.db.rows import one, rows, run, scalar

ROLES = {
    "stores": "Stores", "lab": "Lab", "dyeing": "Dyeing", "finishing": "Finishing",
    "qc": "Quality check", "dispatch": "Dispatch", "manager": "Manager",
}

# What each role fills when it presses Done. Only its own stage's fields.
FORMS: dict[str, list[dict]] = {
    "inward": [
        {"key": "weighed_kg", "label": "Weighed (kg)", "type": "number", "required": True},
        {"key": "rolls", "label": "Rolls", "type": "number"},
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

# Hours a step has taken so far (still open) or took (finished).
HOURS = "EXTRACT(EPOCH FROM (COALESCE(s.finished_at, now()) - s.entered_at)) / 3600.0"

OPEN_STEP = f"""
SELECT l.id, l.lot_no, l.party, l.fabric, l.colour, l.grey_kg, l.rolls, l.due_date, l.redyes,
       s.id AS step_id, s.stage, s.entered_at, s.started_at, st.target_hours,
       p.name AS started_by_name,
       ROUND(({HOURS})::numeric, 1) AS hours,
       ({HOURS}) > st.target_hours AS late
FROM lots l
JOIN steps s ON s.lot_id = l.id AND s.finished_at IS NULL
JOIN stages st ON st.key = s.stage
LEFT JOIN people p ON p.id = s.started_by
"""


def stages(conn: Connection) -> list[dict]:
    out = rows(conn, "SELECT key, name, role, position, target_hours FROM stages ORDER BY position")
    for s in out:
        s["fields"] = FORMS[s["key"]]
    return out


def person(conn: Connection, person_id: int) -> dict:
    p = one(conn, "SELECT id, name, role FROM people WHERE id = ? AND active", (person_id,))
    if not p:
        raise HttpError(400, "Pick who you are first")
    return p


def enter(conn: Connection, lot_id: int, stage: str) -> None:
    run(conn, "INSERT INTO steps (lot_id, stage) VALUES (?, ?)", (lot_id, stage))
    run(conn, "UPDATE lots SET stage = ? WHERE id = ?", (stage, lot_id))


def create_lot(conn: Connection, body: dict, person_id: int) -> int:
    p = person(conn, person_id)
    if p["role"] not in ("stores", "manager"):
        raise HttpError(403, "Only Stores can register a new lot")
    for key, label in (("party", "Party"), ("fabric", "Fabric"), ("colour", "Colour")):
        if not str(body.get(key) or "").strip():
            raise HttpError(400, f"{label} is needed")
    kg = float(body.get("grey_kg") or 0)
    if kg <= 0:
        raise HttpError(400, "Grey weight (kg) is needed")
    lot_no = str(body.get("lot_no") or "").strip() or next_lot_no(conn)
    lot_id = scalar(conn, "INSERT INTO lots (lot_no, party, fabric, colour, grey_kg, rolls, due_date) "
                          "VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id",
                    (lot_no, body["party"].strip(), body["fabric"].strip(), body["colour"].strip(), kg,
                     int(body["rolls"]) if body.get("rolls") else None, body.get("due_date") or None))
    enter(conn, lot_id, "inward")
    return lot_id


def next_lot_no(conn: Connection) -> str:
    n = scalar(conn, "SELECT COALESCE(MAX(NULLIF(regexp_replace(lot_no, '\\D', '', 'g'), '')::int), 1000) + 1 FROM lots")
    return f"L-{n}"


def open_step(conn: Connection, lot_id: int) -> dict:
    step = one(conn, "SELECT s.id, s.stage, s.started_at, st.role FROM steps s JOIN stages st ON st.key = s.stage "
                     "WHERE s.lot_id = ? AND s.finished_at IS NULL", (lot_id,))
    if not step:
        raise HttpError(400, "This lot is already dispatched")
    return step


def check_role(p: dict, step: dict) -> None:
    if p["role"] != "manager" and p["role"] != step["role"]:
        raise HttpError(403, f"This lot is with {ROLES[step['role']]} now")


def start(conn: Connection, lot_id: int, person_id: int) -> None:
    p, step = person(conn, person_id), open_step(conn, lot_id)
    check_role(p, step)
    if step["started_at"]:
        raise HttpError(400, "Already started")
    run(conn, "UPDATE steps SET started_at = now(), started_by = ? WHERE id = ?", (p["id"], step["id"]))


def finish(conn: Connection, lot_id: int, person_id: int, data: dict, note: str = "") -> str:
    """Close the lot's open step and send it to the next stage. Returns where it went."""
    p, step = person(conn, person_id), open_step(conn, lot_id)
    check_role(p, step)
    clean = {}
    for f in FORMS[step["stage"]]:
        value = str(data.get(f["key"]) or "").strip()
        if f.get("required") and not value:
            raise HttpError(400, f"{f['label']} is needed")
        if value and f.get("options") and value not in f["options"]:
            raise HttpError(400, f"{f['label']}: pick one of the choices")
        if value:
            clean[f["key"]] = value
    result = "done"
    if step["stage"] == "qc":
        result = "pass" if clean["result"] == "Pass" else "fail"
        if result == "fail" and not clean.get("reason"):
            raise HttpError(400, "Say why it failed")
    run(conn, "UPDATE steps SET started_at = COALESCE(started_at, now()), started_by = COALESCE(started_by, ?), "
              "finished_at = now(), finished_by = ?, result = ?, data = ?::jsonb, note = ? WHERE id = ?",
        (p["id"], p["id"], result, json_text(clean), note.strip(), step["id"]))
    if result == "fail":
        run(conn, "UPDATE lots SET redyes = redyes + 1 WHERE id = ?", (lot_id,))
        enter(conn, lot_id, "dyeing")
        return "dyeing"
    nxt = scalar(conn, "SELECT key FROM stages WHERE position > (SELECT position FROM stages WHERE key = ?) "
                       "ORDER BY position LIMIT 1", (step["stage"],))
    if nxt:
        enter(conn, lot_id, nxt)
        return nxt
    run(conn, "UPDATE lots SET stage = NULL, closed_at = now() WHERE id = ?", (lot_id,))
    return "dispatched"


def json_text(d: dict) -> str:
    return json.dumps(d, ensure_ascii=False)


def move(conn: Connection, lot_id: int, person_id: int, stage: str, reason: str = "") -> None:
    """Manager drags a lot to another stage on the board: close its open step as 'moved' and open the new one."""
    p, step = person(conn, person_id), open_step(conn, lot_id)
    if p["role"] != "manager":
        raise HttpError(403, "Only the manager can move lots on the board")
    if not scalar(conn, "SELECT 1 FROM stages WHERE key = ?", (stage,)):
        raise HttpError(400, "No such stage")
    if stage == step["stage"]:
        raise HttpError(400, "The lot is already there")
    run(conn, "UPDATE steps SET finished_at = now(), finished_by = ?, result = 'moved', note = ? WHERE id = ?",
        (p["id"], reason.strip(), step["id"]))
    enter(conn, lot_id, stage)


def todo(conn: Connection, role: str) -> dict:
    """A role's dashboard: waiting for them, in progress, and finished today."""
    stage_keys = [s["key"] for s in rows(conn, "SELECT key FROM stages WHERE role = ?", (role,))]
    if not stage_keys:
        raise HttpError(404, "No such role")
    open_rows = rows(conn, OPEN_STEP + " WHERE s.stage = ANY(?) ORDER BY s.entered_at", (stage_keys,))
    done = rows(conn, f"""
        SELECT l.id, l.lot_no, l.party, l.fabric, l.colour, l.grey_kg, s.finished_at, s.result, p.name AS by_name,
               ROUND(({HOURS})::numeric, 1) AS hours, ({HOURS}) > st.target_hours AS late, st.target_hours
        FROM steps s JOIN lots l ON l.id = s.lot_id JOIN stages st ON st.key = s.stage
        LEFT JOIN people p ON p.id = s.finished_by
        WHERE s.stage = ANY(?) AND s.finished_at >= date_trunc('day', now())
        ORDER BY s.finished_at DESC""", (stage_keys,))
    return {
        "waiting": [r for r in open_rows if not r["started_at"]],
        "in_progress": [r for r in open_rows if r["started_at"]],
        "done_today": done,
    }


def board(conn: Connection) -> dict:
    lots = rows(conn, OPEN_STEP + " ORDER BY s.entered_at")
    dispatched = rows(conn, "SELECT id, lot_no, party, colour, grey_kg, closed_at, redyes FROM lots "
                            "WHERE stage IS NULL AND closed_at >= now() - interval '7 days' ORDER BY closed_at DESC")
    return {"lots": lots, "dispatched": dispatched}


def lot_detail(conn: Connection, lot_id: int) -> dict:
    lot = one(conn, "SELECT l.*, st.name AS stage_name FROM lots l LEFT JOIN stages st ON st.key = l.stage "
                    "WHERE l.id = ?", (lot_id,))
    if not lot:
        raise HttpError(404, "Lot not found")
    lot["steps"] = rows(conn, f"""
        SELECT s.id, s.stage, st.name AS stage_name, s.entered_at, s.started_at, s.finished_at, s.result, s.data,
               s.note, ps.name AS started_by, pf.name AS finished_by, st.target_hours,
               ROUND(({HOURS})::numeric, 1) AS hours, ({HOURS}) > st.target_hours AS late,
               ROUND((EXTRACT(EPOCH FROM (COALESCE(s.started_at, now()) - s.entered_at)) / 3600.0)::numeric, 1)
                   AS wait_hours
        FROM steps s JOIN stages st ON st.key = s.stage
        LEFT JOIN people ps ON ps.id = s.started_by LEFT JOIN people pf ON pf.id = s.finished_by
        WHERE s.lot_id = ? ORDER BY s.entered_at, s.id""", (lot_id,))
    return lot


def report(conn: Connection, days: int) -> dict:
    """Per stage: how many done, average hours, how many late, for the last N days."""
    since = "now() - make_interval(days => ?::int)"
    by_stage = rows(conn, f"""
        SELECT st.key, st.name, st.target_hours,
               COUNT(s.id) FILTER (WHERE s.finished_at IS NOT NULL) AS done,
               ROUND(AVG({HOURS}) FILTER (WHERE s.finished_at IS NOT NULL)::numeric, 1) AS avg_hours,
               COUNT(s.id) FILTER (WHERE s.finished_at IS NOT NULL AND {HOURS} > st.target_hours) AS late,
               COUNT(s.id) FILTER (WHERE s.finished_at IS NULL) AS open_now,
               COUNT(s.id) FILTER (WHERE s.finished_at IS NULL AND {HOURS} > st.target_hours) AS late_now
        FROM stages st LEFT JOIN steps s ON s.stage = st.key AND (s.finished_at IS NULL OR s.finished_at >= {since})
        GROUP BY st.key ORDER BY st.position""", (days,))
    late_steps = rows(conn, f"""
        SELECT l.id AS lot_id, l.lot_no, l.party, st.name AS stage_name, s.started_at, s.finished_at,
               ROUND(({HOURS})::numeric, 1) AS hours, st.target_hours
        FROM steps s JOIN lots l ON l.id = s.lot_id JOIN stages st ON st.key = s.stage
        WHERE {HOURS} > st.target_hours AND (s.finished_at IS NULL OR s.finished_at >= {since})
        ORDER BY s.finished_at DESC NULLS FIRST LIMIT 50""", (days,))
    redyes = rows(conn, f"""
        SELECT l.id AS lot_id, l.lot_no, l.party, l.colour, s.finished_at, s.data->>'reason' AS reason
        FROM steps s JOIN lots l ON l.id = s.lot_id
        WHERE s.result = 'fail' AND s.finished_at >= {since} ORDER BY s.finished_at DESC""", (days,))
    return {"by_stage": by_stage, "late_steps": late_steps, "redyes": redyes}
