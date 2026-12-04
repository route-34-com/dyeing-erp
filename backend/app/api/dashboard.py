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
    by_stage = [{"key": s["key"], "name": s["name"], "target_hours": s["target_hours"],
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
        "late_lots": sorted([l for l in lots if l["late"]], key=lambda l: l["hours"] - l["target_hours"], reverse=True)[:5],
        "recent": list_entries(conn, {"group": "lot", "limit": 8})["entries"],
    }
