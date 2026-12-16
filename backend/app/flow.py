"""The lot workflow: each stage's form, moving a lot on, and the late/time sums the manager sees."""
import json

from sqlalchemy import Connection

from app.core.errors import HttpError
from app.core.values import number
from app.db.dialect import Sql
from app.db.rows import marks, one, rows, run, scalar
from app.services.audit import record

ROLES = {
    "office": "Office", "lab": "Lab", "dyeing": "Supervisor", "cropping": "Cropping & shearing", "dispatch": "Packing & delivery",
    "manager": "Manager",
}
OPERATOR = {"key": "operator", "label": "Operator", "list": "operators"}
CHECK = [
    {"key": "result", "label": "Check", "type": "select", "required": True, "options": ["Pass", "Fail"]},
    {"key": "reason", "label": "What is wrong", "type": "textarea"},
]

FORMS: dict[str, list[dict]] = {
    "dyeing": [
        {**OPERATOR, "label": "Machine operator", "required": True},
        {"key": "loading_kg", "label": "Loading weight (kg)", "type": "number", "required": True},
        {"key": "supervisor", "label": "Shift supervisor", "list": "operators"},
        {"key": "extra_operator", "label": "Extra machine operator", "list": "operators"},
        {"key": "extra_pay", "label": "Extra work counts as", "type": "select", "options": ["Half day", "Full day"]},
    ],
    "hydro": [OPERATOR],
    "dryer": [OPERATOR, {"key": "dry_kg", "label": "Dry weight (kg)", "type": "number"}],
    "cropping": [
        *CHECK,
        {"key": "sides", "label": "Sides done", "type": "select", "required": True, "options": ["One side", "Both sides"]},
        OPERATOR,
    ],
    "packing": [
        *CHECK,
        {"key": "packed_kg", "label": "Packed (kg)", "type": "number", "required": True},
        {"key": "rolls", "label": "Rolls", "type": "number", "whole": True},
        {"key": "bundles", "label": "Bundles", "type": "number", "whole": True},
        {"key": "product", "label": "Product", "required": True, "list": "products"},
        {"key": "size", "label": "Size"},
        {"key": "vehicle", "label": "Vehicle no."},
    ],
}
DC_CODE = {"table": "lots", "code": "dc_no", "prefix": "DC-", "first": 1}


def hours_sql(q: Sql) -> str:
    """Hours a step has taken so far (still open) or took (finished)."""
    return q.hours(f"COALESCE(s.finished_at, {q.now})", "s.entered_at")


def open_step_sql(q: Sql) -> str:
    h = hours_sql(q)
    return f"""
SELECT l.id, l.lot_no, l.party, l.fabric, l.colour, l.grey_kg, l.rolls, l.due_date, l.redyes,
       l.machine_id, m.name AS machine, l.job_type, l.finish, o.size,
       s.id AS step_id, s.job_no, s.stage, s.entered_at, s.started_at, st.target_hours,
       p.name AS started_by_name,
       (SELECT c.matches FROM shade_checks c WHERE c.step_id = s.id ORDER BY c.id DESC LIMIT 1) AS shade_ok,
       (SELECT {q.json_get('d.data', 'loading_kg')} FROM steps d WHERE d.lot_id = l.id AND d.stage = 'dyeing' AND d.result = 'done'
        ORDER BY d.id DESC LIMIT 1) AS loaded_kg,
       {q.round1(h)} AS hours,
       {h} > st.target_hours AS late
FROM lots l
JOIN steps s ON s.lot_id = l.id AND s.finished_at IS NULL
JOIN stages st ON st.key = s.stage
LEFT JOIN people p ON p.id = s.started_by
LEFT JOIN machines m ON m.id = l.machine_id
LEFT JOIN sales_orders o ON o.id = l.order_id
"""


def flags(items: list[dict]) -> list[dict]:
    """Make yes/no columns real booleans (SQLite gives 0 or 1)."""
    for item in items:
        if "late" in item:
            item["late"] = bool(item["late"])
        if item.get("shade_ok") is not None:
            item["shade_ok"] = bool(item["shade_ok"])
    return items


def stages(conn: Connection) -> list[dict]:
    out = rows(conn, "SELECT key, name, role, position, target_hours FROM stages WHERE active ORDER BY position")
    for s in out:
        s["fields"] = FORMS[s["key"]]
    return out


def next_job_no(conn: Connection) -> int:
    """Return the next job card number; every dyeing, re-process too, gets its own."""
    return (scalar(conn, "SELECT MAX(job_no) FROM steps") or 0) + 1


def enter(conn: Connection, lot_id: int, stage: str) -> None:
    run(conn, "INSERT INTO steps (lot_id, stage, job_no) VALUES (?, ?, ?)",
        (lot_id, stage, next_job_no(conn) if stage == "dyeing" else None))
    run(conn, "UPDATE lots SET stage = ? WHERE id = ?", (stage, lot_id))


def open_step(conn: Connection, lot_id: int) -> dict:
    step = one(conn, "SELECT s.id, s.stage, s.started_at, st.role, st.name AS stage_name, l.lot_no, l.cropping "
                     "FROM steps s JOIN stages st ON st.key = s.stage JOIN lots l ON l.id = s.lot_id "
                     "WHERE s.lot_id = ? AND s.finished_at IS NULL", (lot_id,))
    if not step:
        raise HttpError(400, "This batch is already delivered")
    return step


def check_role(p: dict, step: dict) -> None:
    from app.services.permissions import can

    if not can(p["role"], "lots.work_any") and p["role"] != step["role"]:
        raise HttpError(403, f"This batch is with {ROLES[step['role']]} now")


def start(conn: Connection, lot_id: int, p: dict) -> None:
    step = open_step(conn, lot_id)
    check_role(p, step)
    if step["started_at"]:
        raise HttpError(400, "Already started")
    run(conn, f"UPDATE steps SET started_at = {Sql(conn).now}, started_by = ? WHERE id = ?", (p["id"], step["id"]))
    record(conn, p, "lot.start", "lot", lot_id, step["lot_no"], {"stage": step["stage_name"]}, p.get("ip", ""))


def next_stage(conn: Connection, step: dict) -> str | None:
    """Return the stage after this one, passing cropping when the order is for packing only."""
    keys = [s["key"] for s in stages(conn)]
    return next((key for key in keys[keys.index(step["stage"]) + 1:] if key != "cropping" or step["cropping"]), None)


def read_form(stage: str, data: dict) -> dict:
    """Return a stage's filled fields; a failed check needs only its reason."""
    failed = any(f["key"] == "result" for f in FORMS[stage]) and data.get("result") == "Fail"
    clean = {}
    for f in CHECK if failed else FORMS[stage]:
        value = str(data.get(f["key"]) or "").strip()
        if f.get("required") and not value:
            raise HttpError(400, f"{f['label']} is needed")
        if value and f.get("options") and value not in f["options"]:
            raise HttpError(400, f"{f['label']}: pick one of the choices")
        if value and f.get("type") == "number":
            number(value, f["label"], f.get("whole", False))
        if value:
            clean[f["key"]] = value
    if failed and not clean.get("reason"):
        raise HttpError(400, "Say what is wrong")
    if not failed:
        clean.pop("reason", None)
    return clean


def finish(conn: Connection, lot_id: int, p: dict, data: dict, note: str = "") -> str:
    """Close the lot's open step and send it to the next stage. Returns where it went."""
    from app.services.batches import close_order
    from app.services.records import next_code

    step = open_step(conn, lot_id)
    check_role(p, step)
    clean = read_form(step["stage"], data)
    result = {"Pass": "pass", "Fail": "fail"}.get(clean.get("result"), "done")
    q = Sql(conn)
    run(conn, f"UPDATE steps SET started_at = COALESCE(started_at, {q.now}), started_by = COALESCE(started_by, ?), "
              f"finished_at = {q.now}, finished_by = ?, result = ?, data = {q.json_param}, note = ? WHERE id = ?",
        (p["id"], p["id"], result, json_text(clean), note.strip(), step["id"]))
    if result == "fail":
        run(conn, "UPDATE lots SET redyes = redyes + 1 WHERE id = ?", (lot_id,))
        enter(conn, lot_id, "dyeing")
        nxt = "dyeing"
    else:
        nxt = next_stage(conn, step)
        if nxt:
            enter(conn, lot_id, nxt)
        else:
            run(conn, f"UPDATE lots SET stage = NULL, closed_at = {q.now}, dc_no = ? WHERE id = ?", (next_code(conn, DC_CODE), lot_id))
            close_order(conn, lot_id)
            nxt = "dispatched"
    labels = {f["key"]: f["label"] for f in FORMS[step["stage"]]}
    record(conn, p, "lot.fail_qc" if result == "fail" else "lot.done", "lot", lot_id, step["lot_no"],
           {"stage": step["stage_name"], "entered": {labels[k]: v for k, v in clean.items()}, "note": note.strip(),
            "sent_to": stage_name(conn, nxt)}, p.get("ip", ""))
    return nxt


def stage_name(conn: Connection, key: str) -> str:
    """Return a stage's name, or 'Delivered' once the batch has left."""
    return scalar(conn, "SELECT name FROM stages WHERE key = ?", (key,)) or "Delivered"


def json_text(d: dict) -> str:
    return json.dumps(d, ensure_ascii=False)


def move(conn: Connection, lot_id: int, p: dict, stage: str, reason: str = "") -> None:
    """Manager drags a lot to another stage on the board: close its open step as 'moved' and open the new one."""
    step = open_step(conn, lot_id)
    from app.services.permissions import can

    if not can(p["role"], "lots.move"):
        raise HttpError(403, "Only the manager can move lots on the board")
    if not scalar(conn, "SELECT 1 FROM stages WHERE active AND key = ?", (stage,)):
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
    stage_keys = [s["key"] for s in rows(conn, "SELECT key FROM stages WHERE active AND role = ? ORDER BY position", (role,))]
    if not stage_keys:
        raise HttpError(404, "No such role")
    q = Sql(conn)
    h = hours_sql(q)
    within = f"s.stage IN ({marks(stage_keys)})"
    open_rows = flags(rows(conn, open_step_sql(q) + f" WHERE {within} ORDER BY s.entered_at", stage_keys))
    done = flags(rows(conn, f"""
        SELECT l.id, l.lot_no, l.party, l.fabric, l.colour, l.grey_kg, st.name AS stage_name, s.finished_at, s.result, p.name AS by_name,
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
    dispatched = rows(conn, "SELECT id, lot_no, party, colour, grey_kg, closed_at, redyes, dc_no FROM lots "
                            f"WHERE stage IS NULL AND closed_at >= {q.days_ago} ORDER BY closed_at DESC", (7,))
    return {"lots": lots, "dispatched": dispatched}


def lot_detail(conn: Connection, lot_id: int) -> dict:
    from app.services.records import grey_taken

    lot = one(conn, "SELECT l.*, st.name AS stage_name, o.order_no, o.order_name, o.size, o.gsm, o.packing, "
                    "c.address, c.gst_no, g.grey_lot_no, g.party_dc_no, g.qty_kg AS inward_kg, g.rolls AS inward_rolls, w.name AS supplier, r.recipe_code, m.name AS machine "
                    "FROM lots l LEFT JOIN stages st ON st.key = l.stage LEFT JOIN sales_orders o ON o.id = l.order_id "
                    "LEFT JOIN grey_inwards g ON g.id = l.inward_id LEFT JOIN recipes r ON r.id = l.recipe_id "
                    "LEFT JOIN customers c ON c.id = o.customer_id LEFT JOIN machines m ON m.id = l.machine_id LEFT JOIN suppliers w ON w.id = g.supplier_id "
                    "WHERE l.id = ?", (lot_id,))
    if not lot:
        raise HttpError(404, "Lot not found")
    lot["job"], lot["cropping"] = json.loads(lot["job"]), bool(lot["cropping"])
    lot["total_litres"] = round(lot["litres"] * len(lot["job"]), 1) if lot["litres"] else None
    kg, rolls = grey_taken(conn, lot["inward_id"])
    inward_kg, inward_rolls = lot.pop("inward_kg"), lot.pop("inward_rolls")
    lot["balance_kg"] = round(inward_kg - kg, 2) if inward_kg is not None else None
    lot["balance_rolls"] = inward_rolls - rolls if inward_rolls is not None else None
    q = Sql(conn)
    h = hours_sql(q)
    wait = q.hours(f"COALESCE(s.started_at, {q.now})", "s.entered_at")
    lot["steps"] = flags(rows(conn, f"""
        SELECT s.id, s.stage, s.job_no, st.name AS stage_name, s.entered_at, s.started_at, s.finished_at, s.result, s.data,
               s.note, ps.name AS started_by, pf.name AS finished_by, st.target_hours,
               {q.round1(h)} AS hours, {h} > st.target_hours AS late, {q.round1(wait)} AS wait_hours
        FROM steps s JOIN stages st ON st.key = s.stage
        LEFT JOIN people ps ON ps.id = s.started_by LEFT JOIN people pf ON pf.id = s.finished_by
        WHERE s.lot_id = ? ORDER BY s.entered_at, s.id""", (lot_id,)))
    for step in lot["steps"]:
        if isinstance(step["data"], str):
            step["data"] = json.loads(step["data"] or "{}")
    lot["checks"] = rows(conn, "SELECT c.id, c.step_id, c.at, c.matches, c.additions, c.note, p.name AS by_name FROM shade_checks c "
                               "LEFT JOIN people p ON p.id = c.person_id WHERE c.lot_id = ? ORDER BY c.id", (lot_id,))
    for check in lot["checks"]:
        check["matches"], check["additions"] = bool(check["matches"]), json.loads(check["additions"])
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
        WHERE st.active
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
