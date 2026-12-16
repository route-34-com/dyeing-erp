"""The production report: what each machine dyed per shift and day, kept like the company's own sheets, and the month so far."""
import json
from datetime import date, datetime, timedelta

from sqlalchemy import Connection

from app.core.clock import IST, ist_day_start
from app.core.errors import HttpError
from app.core.values import iso_date
from app.db.rows import rows
from app.services.records import JOB_TYPES, MACHINE_UNITS

DAY_START, NIGHT_START = 9, 21
SHIFTS = ["Day", "Night"]

STEPS = """
SELECT s.id, s.stage, s.job_no, s.started_at, s.finished_at, s.data, s.note, l.id AS lot_id, l.lot_no, l.party, l.colour, l.grey_kg, l.rolls,
       l.job_type, l.card, l.machine_id, m.name AS machine, m.unit,
       (SELECT COUNT(*) FROM steps b WHERE b.lot_id = l.id AND b.stage = 'dyeing' AND b.result = 'done' AND b.id < s.id) AS dyed_before
FROM steps s JOIN lots l ON l.id = s.lot_id LEFT JOIN machines m ON m.id = l.machine_id
"""


def moment(value: str) -> datetime:
    """Return a stored time in Indian time."""
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(IST)


def shift_of(value: str) -> tuple[date, str]:
    """Return the production day and shift of a moment: day 9 am to 9 pm, night until 9 am the next morning."""
    at = moment(value)
    if at.hour < DAY_START:
        return at.date() - timedelta(days=1), "Night"
    return at.date(), "Day" if at.hour < NIGHT_START else "Night"


def production_today() -> date:
    """Return the production day running now."""
    return shift_of(datetime.now(IST).isoformat())[0]


def day_opens(day: date) -> datetime:
    return ist_day_start(day) + timedelta(hours=DAY_START)


def known_unit(unit: str) -> str:
    if unit not in MACHINE_UNITS:
        raise HttpError(400, "Pick the colour or the white unit")
    return unit


def shape(row: dict) -> dict:
    """Return one finished or running step as a line of the sheet."""
    data = json.loads(row["data"] or "{}") if isinstance(row["data"], str) else row["data"] or {}
    end = row["finished_at"]
    day, shift = shift_of(end) if end else (production_today(), shift_of(row["started_at"])[1])
    hours = (moment(end) - moment(row["started_at"])).total_seconds() / 3600 if end and row["started_at"] else None
    weight = data.get("loading_kg") if row["stage"] == "dyeing" else data.get("dry_kg")
    return {
        "stage": row["stage"], "lot_id": row["lot_id"], "lot_no": row["lot_no"], "job_no": row["job_no"], "party": row["party"],
        "shade": row["colour"], "rolls": row["rolls"], "kg": float(weight or row["grey_kg"]), "job_type": row["job_type"],
        "machine_id": row["machine_id"], "machine": row["machine"], "unit": row["unit"] or ("White" if row["card"] == "White" else "Colour"),
        "reprocess": row["dyed_before"] > 0, "loaded_at": row["started_at"], "unloaded_at": end, "hours": round(hours, 1) if hours is not None else None,
        "operator": data.get("operator"), "supervisor": data.get("supervisor"), "extra_operator": data.get("extra_operator"),
        "extra_pay": data.get("extra_pay"), "remarks": row["note"], "day": day, "shift": shift}


def finished(conn: Connection, first: date, last: date, unit: str) -> list[dict]:
    """Return what the unit finished in dyeing, hydro and dryer between two production days, both included."""
    found = rows(conn, STEPS + " WHERE s.stage IN ('dyeing', 'hydro', 'dryer') AND s.result = 'done' AND s.finished_at >= ? AND s.finished_at < ? "
                               "ORDER BY s.finished_at, s.id", (day_opens(first), day_opens(last + timedelta(days=1))))
    return [line for line in map(shape, found) if line["unit"] == unit]


def kg(lines: list[dict], **wanted) -> float:
    """Add up the kg of the lines that have these values."""
    return round(sum(line["kg"] for line in lines if all(line[k] == v for k, v in wanted.items())), 2)


def by_type(lines: list[dict]) -> dict:
    """Return kg dyed for each type of work; re-process stays outside the total, as on the company's sheet."""
    fresh = [line for line in lines if line["stage"] == "dyeing" and not line["reprocess"]]
    return {"types": {t: kg(fresh, job_type=t) for t in JOB_TYPES}, "total": kg(fresh), "reprocess": kg(lines, stage="dyeing", reprocess=True)}


def by_machine(conn: Connection, unit: str, lines: list[dict]) -> list[dict]:
    """Return every machine of the unit with its kg and batches, the idle ones too."""
    machines = rows(conn, "SELECT id, name, capacity_kg, active FROM machines WHERE unit = ? ORDER BY name", (unit,))
    out = [{"id": m["id"], "name": m["name"], "capacity_kg": m["capacity_kg"], "active": bool(m["active"]),
            "kg": kg(lines, stage="dyeing", machine_id=m["id"]),
            "batches": sum(line["stage"] == "dyeing" and line["machine_id"] == m["id"] for line in lines)} for m in machines]
    return [m for m in out if m["active"] or m["batches"]]


def names(lines: list[dict], key: str) -> list[str]:
    return list(dict.fromkeys(line[key] for line in lines if line[key]))


def daily(conn: Connection, day: str, unit: str) -> dict:
    """Return one production day of a unit: jobs, machines, types with the month so far, shifts and extra operators."""
    known_unit(unit)
    chosen = date.fromisoformat(iso_date(day, "Day")) if day else production_today()
    month = finished(conn, chosen.replace(day=1), chosen, unit)
    today, before = [x for x in month if x["day"] == chosen], [x for x in month if x["day"] < chosen]
    dyed = [x for x in today if x["stage"] == "dyeing"]
    running = []
    if chosen == production_today():
        found = rows(conn, STEPS + " WHERE s.stage = 'dyeing' AND s.finished_at IS NULL AND s.started_at IS NOT NULL ORDER BY s.started_at")
        running = [line for line in map(shape, found) if line["unit"] == unit]
    extra = [{k: line[k] for k in ("extra_operator", "machine", "lot_id", "lot_no", "shift", "extra_pay", "kg")} for line in dyed if line["extra_operator"]]
    return {
        "day": chosen.isoformat(), "unit": unit, "jobs": [*dyed, *running], "machines": by_machine(conn, unit, today),
        "summary": [{"name": name, **by_type(lines)} for name, lines in (("Today", today), ("Month till yesterday", before), ("Month so far", month))],
        "shifts": [{"shift": s, "supervisors": names([x for x in dyed if x["shift"] == s], "supervisor"), "dyed_kg": kg(today, stage="dyeing", shift=s),
                    "hydro_kg": kg(today, stage="hydro", shift=s), "dryer_kg": kg(today, stage="dryer", shift=s)} for s in SHIFTS],
        "extra": extra}


def monthly(conn: Connection, month: str, unit: str) -> dict:
    """Return a month of a unit day by day, with machine and type totals and every extra-machine shift."""
    known_unit(unit)
    first = date.fromisoformat(iso_date(f"{month}-01", "Month")) if month else production_today().replace(day=1)
    last = (first + timedelta(days=32)).replace(day=1) - timedelta(days=1)
    lines = finished(conn, first, last, unit)
    days = []
    for offset in range((min(last, production_today()) - first).days + 1):
        day = first + timedelta(days=offset)
        here = [x for x in lines if x["day"] == day]
        days.append({"day": day.isoformat(), "batches": sum(x["stage"] == "dyeing" for x in here), **by_type(here),
                     "hydro_kg": kg(here, stage="hydro"), "dryer_kg": kg(here, stage="dryer")})
    extra: dict[str, dict] = {}
    for line in lines:
        if line["stage"] == "dyeing" and line["extra_operator"]:
            row = extra.setdefault(line["extra_operator"], {"name": line["extra_operator"], "batches": 0, "half_days": set(), "full_days": set()})
            row["batches"] += 1
            if line["extra_pay"]:
                row["full_days" if line["extra_pay"] == "Full day" else "half_days"].add((line["day"], line["shift"]))
    return {
        "month": first.isoformat()[:7], "unit": unit, "days": days, "machines": by_machine(conn, unit, lines),
        "total": {"batches": sum(d["batches"] for d in days), **by_type(lines), "hydro_kg": kg(lines, stage="hydro"), "dryer_kg": kg(lines, stage="dryer")},
        "extra": [{**row, "half_days": len(row["half_days"]), "full_days": len(row["full_days"])} for row in extra.values()]}
