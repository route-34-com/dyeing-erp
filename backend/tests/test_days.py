"""Days on the dashboard, team lists and audit trail start at midnight in India."""
from datetime import datetime, timedelta, timezone

from app.core.database import get_engine
from app.db.dialect import Sql
from app.db.rows import run, scalar

LOT = {"party": "P", "fabric": "F", "colour": "Navy", "grey_kg": 100}
IST = timezone(timedelta(hours=5, minutes=30))


def ist_midnight() -> datetime:
    return datetime.now(IST).replace(hour=0, minute=0, second=0, microsecond=0)


def test_today_starts_at_midnight_ist(app):
    with get_engine().connect() as conn:
        start = scalar(conn, f"SELECT {Sql(conn).today}")
    assert datetime.fromisoformat(start.replace("Z", "+00:00")) == ist_midnight()


def test_dashboard_counts_a_lot_on_its_indian_day(login):
    lot = login("stores").post("/api/lots", json=LOT).json()["id"]
    with get_engine().connect() as conn, conn.begin():
        run(conn, "UPDATE lots SET created_at = ? WHERE id = ?", (ist_midnight(), lot))
    last = login("manager").get("/api/dashboard").json()["throughput"][-1]
    assert last == {"day": ist_midnight().date().isoformat(), "in": 1, "out": 0}


def test_audit_dates_are_indian_days(login):
    m = login("manager")
    with get_engine().connect() as conn, conn.begin():
        run(conn, "UPDATE audit_log SET at = ?", (ist_midnight(),))
    day = ist_midnight().date()
    today = m.get("/api/audit", params={"from": day.isoformat(), "to": day.isoformat()}).json()["entries"]
    before = m.get("/api/audit", params={"to": (day - timedelta(days=1)).isoformat()}).json()["entries"]
    assert len(today) == 1 and before == []
