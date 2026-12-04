import csv
import io
from datetime import datetime

from fastapi import APIRouter, Request
from fastapi.responses import Response

from app.api.deps import Conn, allowed

Manager = allowed("audit.view")
from app.services.audit import list_entries
from app.services.email_templates import IST

router = APIRouter(prefix="/api")


@router.get("/audit")
def audit(request: Request, _: Manager, conn: Conn):
    return list_entries(conn, dict(request.query_params))


def flat(details: dict) -> str:
    """Details as one readable line: key: value, changes as from → to."""
    parts = []
    for key, value in details.items():
        if isinstance(value, dict) and set(value) == {"from", "to"}:
            value = f"{value['from']} → {value['to']}"
        elif isinstance(value, dict):
            value = ", ".join(f"{k}: {v}" for k, v in value.items())
        parts.append(f"{key.replace('_', ' ')}: {value}")
    return "; ".join(parts)


@router.get("/audit/export")
def export(request: Request, _: Manager, conn: Conn):
    """Every entry matching the filters (up to 20,000) as CSV."""
    query = {**dict(request.query_params), "limit": 200}
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["When (IST)", "Person", "Action", "Record", "Details", "IP"])
    written = 0
    while written < 20000:
        page = list_entries(conn, query)
        for e in page["entries"]:
            at = datetime.fromisoformat(str(e["at"]).replace("Z", "+00:00")).astimezone(IST).strftime("%Y-%m-%d %H:%M:%S")
            writer.writerow([at, e["person_name"], e["action"], e["label"], flat(e["details"]), e["ip"]])
        written += len(page["entries"])
        if not page["next"]:
            break
        query["before"] = page["next"]
    return Response(out.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="audit-trail-{datetime.now(IST):%Y-%m-%d}.csv"'})
