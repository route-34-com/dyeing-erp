from fastapi import APIRouter, Body, Depends, Header
from sqlalchemy import Connection

from app import flow
from app.core.database import get_conn
from app.core.errors import HttpError
from app.db.rows import one, rows, run, scalar

router = APIRouter(prefix="/api")


def who(x_person: int | None = Header(default=None)) -> int:
    """The person using the screen (picked on the start page, sent with every write)."""
    if not x_person:
        raise HttpError(400, "Pick who you are first")
    return x_person


@router.post("/login")
def login(body: dict = Body(...), conn: Connection = Depends(get_conn)):
    """Dummy login for the prototype: sign in by role; username and password are not checked yet (even empty)."""
    role = str(body.get("role") or "")
    if role not in flow.ROLES:
        raise HttpError(400, "Pick your role")
    found = one(conn, "SELECT id, name, role FROM people WHERE active AND role = ? ORDER BY id LIMIT 1", (role,))
    if found:
        return found
    pid = scalar(conn, "INSERT INTO people (name, role) VALUES (?, ?) RETURNING id", (flow.ROLES[role], role))
    return {"id": pid, "name": flow.ROLES[role], "role": role}


@router.get("/people")
def people(conn: Connection = Depends(get_conn)):
    return rows(conn, "SELECT id, name, role FROM people WHERE active ORDER BY id")


@router.get("/stages")
def stages(conn: Connection = Depends(get_conn)):
    return {"stages": flow.stages(conn), "roles": flow.ROLES}


@router.put("/stages/{key}")
def set_target(key: str, body: dict = Body(...), person: int = Depends(who), conn: Connection = Depends(get_conn)):
    if flow.person(conn, person)["role"] != "manager":
        raise HttpError(403, "Only the manager can change target times")
    hours = float(body.get("target_hours") or 0)
    if not 0 < hours <= 500:
        raise HttpError(400, "Target hours must be more than 0")
    run(conn, "UPDATE stages SET target_hours = ? WHERE key = ?", (hours, key))
    return {"ok": True}


@router.get("/todo/{role}")
def todo(role: str, conn: Connection = Depends(get_conn)):
    return flow.todo(conn, role)


@router.get("/board")
def board(conn: Connection = Depends(get_conn)):
    return flow.board(conn)


@router.get("/report")
def report(days: int = 7, conn: Connection = Depends(get_conn)):
    return flow.report(conn, max(1, min(days, 366)))


@router.post("/lots")
def create_lot(body: dict = Body(...), person: int = Depends(who), conn: Connection = Depends(get_conn)):
    return {"id": flow.create_lot(conn, body, person)}


@router.get("/lots/{lot_id}")
def lot(lot_id: int, conn: Connection = Depends(get_conn)):
    return flow.lot_detail(conn, lot_id)


@router.post("/lots/{lot_id}/start")
def start(lot_id: int, person: int = Depends(who), conn: Connection = Depends(get_conn)):
    flow.start(conn, lot_id, person)
    return {"ok": True}


@router.post("/lots/{lot_id}/done")
def done(lot_id: int, body: dict = Body(...), person: int = Depends(who), conn: Connection = Depends(get_conn)):
    return {"next": flow.finish(conn, lot_id, person, body.get("data") or {}, str(body.get("note") or ""))}


@router.post("/lots/{lot_id}/move")
def move(lot_id: int, body: dict = Body(...), person: int = Depends(who), conn: Connection = Depends(get_conn)):
    flow.move(conn, lot_id, person, str(body.get("stage") or ""), str(body.get("reason") or ""))
    return {"ok": True}
