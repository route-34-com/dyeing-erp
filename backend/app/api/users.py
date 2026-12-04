from fastapi import APIRouter, Body, Request

from app.api.deps import Conn, allowed

Manager = allowed("users.manage")
from app.services import access

router = APIRouter(prefix="/api/users")


@router.get("")
def list_all(person: Manager, conn: Conn):
    return [{**p, "you": p["id"] == person["id"]} for p in access.list_people(conn)]


@router.post("/invite")
def invite(request: Request, person: Manager, conn: Conn, body: dict = Body(...)):
    return access.invite(conn, body, person, str(request.base_url))


@router.post("/{person_id}/resend-invite")
def resend(person_id: int, request: Request, person: Manager, conn: Conn):
    return access.resend(conn, person_id, person, str(request.base_url))


@router.post("/{person_id}/reset-link")
def reset_link(person_id: int, request: Request, person: Manager, conn: Conn):
    return access.reset_link(conn, person_id, person, str(request.base_url))


@router.put("/{person_id}")
def change(person_id: int, person: Manager, conn: Conn, body: dict = Body(...)):
    access.change(conn, person_id, body, person)
    return {"ok": True}


@router.delete("/{person_id}")
def remove(person_id: int, person: Manager, conn: Conn):
    access.remove(conn, person_id, person)
    return {"ok": True}
