from fastapi import APIRouter, Body

from app import flow
from app.api.deps import Conn, CurrentPerson, allowed
from app.services.permissions import can
from app.core.errors import HttpError
from app.core.values import number
from app.db.rows import run, scalar
from app.services import batches, production
from app.services.audit import record

router = APIRouter(prefix="/api")


@router.get("/stages")
def stages(conn: Conn):
    return {"stages": flow.stages(conn), "roles": flow.ROLES}


@router.put("/stages/{key}")
def set_target(key: str, person: allowed("targets.edit"), conn: Conn, body: dict = Body(...)):
    hours = number(body.get("target_hours") or 0, "Target hours")
    if not 0 < hours <= 500:
        raise HttpError(400, "Target hours must be more than 0")
    old = scalar(conn, "SELECT target_hours FROM stages WHERE key = ?", (key,))
    if old is None:
        raise HttpError(404, "No such stage")
    run(conn, "UPDATE stages SET target_hours = ? WHERE key = ?", (hours, key))
    record(conn, person, "stage.target", "stage", None, flow.stage_name(conn, key),
           {"target_hours": {"from": old, "to": hours}}, person["ip"])
    return {"ok": True}


@router.get("/todo/{role}")
def todo(role: str, person: CurrentPerson, conn: Conn):
    if person["role"] != role and not can(person["role"], "lists.view_all"):
        raise HttpError(403, "You can only open your own team's list")
    return flow.todo(conn, role)


@router.get("/board")
def board(_: allowed("board.view"), conn: Conn):
    return flow.board(conn)


@router.get("/report")
def report(_: allowed("report.view"), conn: Conn, days: int = 7):
    return flow.report(conn, max(1, min(days, 366)))


@router.post("/lots")
def plan_batch(person: allowed("lots.create"), conn: Conn, body: dict = Body(...)):
    return {"id": batches.plan(conn, body, person)}


@router.put("/lots/{lot_id}/job")
def change_job(lot_id: int, person: allowed("lots.create"), conn: Conn, body: dict = Body(...)):
    batches.change_job(conn, lot_id, body, person)
    return {"ok": True}


@router.post("/lots/{lot_id}/shade-check")
def shade_check(lot_id: int, person: allowed("lots.create"), conn: Conn, body: dict = Body(...)):
    return {"id": batches.check_shade(conn, lot_id, body, person)}


@router.get("/production")
def production_day(_: allowed("production.view"), conn: Conn, day: str = "", unit: str = "Colour"):
    return production.daily(conn, day, unit)


@router.get("/production/month")
def production_month(_: allowed("production.view"), conn: Conn, month: str = "", unit: str = "Colour"):
    return production.monthly(conn, month, unit)


@router.get("/lots/{lot_id}")
def lot(lot_id: int, _: allowed("lots.view"), conn: Conn):
    return flow.lot_detail(conn, lot_id)


@router.post("/lots/{lot_id}/start")
def start(lot_id: int, person: CurrentPerson, conn: Conn):
    flow.start(conn, lot_id, person)
    return {"ok": True}


@router.post("/lots/{lot_id}/done")
def done(lot_id: int, person: CurrentPerson, conn: Conn, body: dict = Body(...)):
    return {"next": flow.finish(conn, lot_id, person, body.get("data") or {}, str(body.get("note") or ""))}


@router.post("/lots/{lot_id}/move")
def move(lot_id: int, person: CurrentPerson, conn: Conn, body: dict = Body(...)):
    flow.move(conn, lot_id, person, str(body.get("stage") or ""), str(body.get("reason") or ""))
    return {"ok": True}
