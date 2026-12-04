from fastapi import APIRouter, Request

from app.api.deps import Conn, allowed

Manager = allowed("audit.view")
from app.services.audit import list_entries

router = APIRouter(prefix="/api")


@router.get("/audit")
def audit(request: Request, _: Manager, conn: Conn):
    return list_entries(conn, dict(request.query_params))
