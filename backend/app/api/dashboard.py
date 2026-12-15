from fastapi import APIRouter

from app import flow
from app.api.deps import Conn, allowed

Manager = allowed("dashboard.view")
from app.db.dialect import Sql
from app.db.rows import scalar
from app.services.audit import list_entries

router = APIRouter(prefix="/api")


@router.get("/dashboard")
def dashboard(_: Manager, conn: Conn):
    """One-glance summary of the floor for the manager's first page."""
    q = Sql(conn)
    board = flow.board(conn)
    lots = board["lots"]
    stages = flow.stages(conn)
    by_stage = [{"key": s["key"], "name": s["name"], "role": s["role"], "target_hours": s["target_hours"],
                 "lots": sum(1 for l in lots if l["stage"] == s["key"]),
                 "late": sum(1 for l in lots if l["stage"] == s["key"] and l["late"]),
                 "kg": sum(l["grey_kg"] for l in lots if l["stage"] == s["key"])} for s in stages]
    return {
        "on_floor": len(lots),
        "kg_on_floor": sum(l["grey_kg"] for l in lots),
        "late": sum(1 for l in lots if l["late"]),
        "redyes": sum(1 for l in lots if l["redyes"]),
        "done_today": scalar(conn, f"SELECT COUNT(*) FROM steps WHERE finished_at >= {q.today}"),
        "dispatched_today": scalar(conn, f"SELECT COUNT(*) FROM lots WHERE stage IS NULL AND closed_at >= {q.today}"),
        "dispatched_week": len(board["dispatched"]),
        "kg_dispatched_week": sum(d["grey_kg"] for d in board["dispatched"]),
        "by_stage": by_stage,
        "before_floor": before_floor(conn),
        "late_lots": sorted([l for l in lots if l["late"]], key=lambda l: l["hours"] - l["target_hours"], reverse=True)[:5],
        "recent": list_entries(conn, {"group": "lot", "limit": 10})["entries"],
        "throughput": throughput(conn),
        "lead_time_hours": scalar(conn, f"SELECT {q.round1('AVG(' + q.hours('closed_at', 'created_at') + ')')} FROM lots "
                                        f"WHERE stage IS NULL AND closed_at >= {q.days_ago}", (30,)),
        "qc_first_pass": qc_first_pass(conn, q),
    }


def before_floor(conn) -> dict:
    """Orders, grey and lab dips still to be turned into batches."""
    from app.core.clock import ist_today
    from app.services.records import list_records

    today = ist_today().isoformat()
    orders = [o for o in list_records(conn, "order") if o["status"] in ("Open", "In production")]
    labs = [lab["status"] for lab in list_records(conn, "lab")]
    return {
        "orders_open": len(orders),
        "kg_to_plan": round(sum(max(o["qty_kg"] - o["planned_kg"], 0) for o in orders), 1),
        "grey_kg": round(sum(g["balance_kg"] for g in list_records(conn, "inward")), 1),
        "labs_open": sum(status in ("Pending", "In progress") for status in labs),
        "labs_with_buyer": labs.count("Sent to buyer"),
        "orders_overdue": sum(bool(o["delivery_date"]) and str(o["delivery_date"]) < today for o in orders),
    }


def throughput(conn) -> list[dict]:
    """Lots in (registered) and out (dispatched) for each of the last 7 days, oldest first."""
    from datetime import datetime, timedelta

    from app.core.clock import IST, ist_day_start, ist_today
    from app.db.rows import rows

    start = ist_day_start(ist_today() - timedelta(days=6))
    made = rows(conn, "SELECT created_at, closed_at FROM lots WHERE created_at >= ? OR closed_at >= ?", (start, start))
    days = [(start + timedelta(days=i)).date() for i in range(7)]

    def day_of(value):
        if not value:
            return None
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).astimezone(IST).date()

    return [{"day": d.isoformat(), "in": sum(1 for r in made if day_of(r["created_at"]) == d),
             "out": sum(1 for r in made if day_of(r["closed_at"]) == d)} for d in days]


def qc_first_pass(conn, q) -> int | None:
    """Share of QC checks in the last 30 days that passed, in percent."""
    passed = scalar(conn, f"SELECT COUNT(*) FROM steps WHERE stage = 'qc' AND result = 'pass' AND finished_at >= {q.days_ago}", (30,))
    failed = scalar(conn, f"SELECT COUNT(*) FROM steps WHERE stage = 'qc' AND result = 'fail' AND finished_at >= {q.days_ago}", (30,))
    return round(100 * passed / (passed + failed)) if passed + failed else None
