"""Walks one lot through every stage, including a failed QC, against a throwaway schema."""
import os
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

os.environ["DB_SCHEMA"] = "dye_test"
LITE = not os.environ.get("DATABASE_URL", "").startswith("postgres")
LITE_FILE = Path(tempfile.gettempdir()) / "dyeing_erp_test.db"
if LITE:
    os.environ["DATABASE_URL"] = f"sqlite:///{LITE_FILE.as_posix()}"

import pytest
from fastapi.testclient import TestClient

from app.core.database import get_engine, reset_engine
from app.db.rows import run, scalar
from app.factory import create_app


def wipe():
    if LITE:
        reset_engine()
        LITE_FILE.unlink(missing_ok=True)
        return
    with get_engine().connect() as conn, conn.begin():
        run(conn, "DROP SCHEMA IF EXISTS dye_test CASCADE")


@pytest.fixture
def client():
    wipe()
    with TestClient(create_app()) as c:
        with get_engine().connect() as conn, conn.begin():
            for name, role in [("S", "stores"), ("L", "lab"), ("D", "dyeing"), ("F", "finishing"), ("Q", "qc"),
                               ("P", "dispatch"), ("M", "manager")]:
                run(conn, "INSERT INTO people (name, role) VALUES (?, ?)", (name, role))
        yield c
    wipe()


ID = {"stores": 1, "lab": 2, "dyeing": 3, "finishing": 4, "qc": 5, "dispatch": 6, "manager": 7}
FILL = {
    "inward": {"weighed_kg": "99"}, "lab": {"recipe_no": "R1", "shade": "Matched first time"},
    "dyeing": {"machine": "Jet 1"}, "finishing": {"process": "Stenter"}, "dispatch": {"dc_no": "DC1", "packed_kg": "95"},
}


def as_(role):
    return {"X-Person": str(ID[role])}


def done(c, lot, role, data):
    r = c.post(f"/api/lots/{lot}/done", json={"data": data}, headers=as_(role))
    assert r.status_code == 200, r.text
    return r.json()["next"]


def test_whole_flow_with_redye(client):
    c = client
    assert c.post("/api/lots", json={"party": "P", "fabric": "F", "colour": "Navy", "grey_kg": 100},
                  headers=as_("lab")).status_code == 403
    lot = c.post("/api/lots", json={"party": "P", "fabric": "F", "colour": "Navy", "grey_kg": 100},
                 headers=as_("stores")).json()["id"]
    assert [x["lot_no"] for x in c.get("/api/todo/stores").json()["waiting"]] == ["L-1001"]

    # someone else's lot is refused; a required field is checked
    assert c.post(f"/api/lots/{lot}/done", json={"data": FILL["inward"]}, headers=as_("lab")).status_code == 403
    assert c.post(f"/api/lots/{lot}/done", json={"data": {}}, headers=as_("stores")).status_code == 400

    assert c.post(f"/api/lots/{lot}/start", headers=as_("stores")).status_code == 200
    assert len(c.get("/api/todo/stores").json()["in_progress"]) == 1
    assert done(c, lot, "stores", FILL["inward"]) == "lab"
    assert len(c.get("/api/todo/lab").json()["waiting"]) == 1
    assert done(c, lot, "lab", FILL["lab"]) == "dyeing"
    assert done(c, lot, "dyeing", FILL["dyeing"]) == "finishing"
    assert done(c, lot, "finishing", FILL["finishing"]) == "qc"
    # fail needs a reason, then goes back to dyeing as a re-dye
    assert c.post(f"/api/lots/{lot}/done", json={"data": {"result": "Fail"}}, headers=as_("qc")).status_code == 400
    assert done(c, lot, "qc", {"result": "Fail", "reason": "Too light"}) == "dyeing"
    assert done(c, lot, "dyeing", FILL["dyeing"]) == "finishing"
    assert done(c, lot, "finishing", FILL["finishing"]) == "qc"
    assert done(c, lot, "qc", {"result": "Pass"}) == "dispatch"
    # the manager may act for anyone
    assert done(c, lot, "manager", FILL["dispatch"]) == "dispatched"

    detail = c.get(f"/api/lots/{lot}").json()
    assert detail["stage"] is None and detail["redyes"] == 1 and len(detail["steps"]) == 9
    assert c.get("/api/board").json()["dispatched"][0]["id"] == lot
    rep = c.get("/api/report").json()
    assert rep["redyes"][0]["reason"] == "Too light"
    assert {s["key"]: s["done"] for s in rep["by_stage"]}["dyeing"] == 2


def test_login_by_role_any_password(client):
    r = client.post("/api/login", json={"role": "lab", "username": "", "password": ""})
    assert r.status_code == 200 and r.json()["role"] == "lab"
    assert client.post("/api/login", json={"role": "nobody"}).status_code == 400


def test_late_after_target(client):
    c = client
    lot = c.post("/api/lots", json={"party": "P", "fabric": "F", "colour": "Navy", "grey_kg": 50},
                 headers=as_("stores")).json()["id"]
    with get_engine().connect() as conn, conn.begin():
        run(conn, "UPDATE steps SET entered_at = ? WHERE lot_id = ?", (datetime.now(timezone.utc) - timedelta(hours=3), lot))
        assert scalar(conn, "SELECT target_hours FROM stages WHERE key = 'inward'") == 2
    assert c.get("/api/board").json()["lots"][0]["late"] is True
    assert c.put("/api/stages/inward", json={"target_hours": 5}, headers=as_("stores")).status_code == 403
    assert c.put("/api/stages/inward", json={"target_hours": 5}, headers=as_("manager")).status_code == 200
    assert c.get("/api/board").json()["lots"][0]["late"] is False


def test_manager_moves_lot_on_board(client):
    c = client
    lot = c.post("/api/lots", json={"party": "P", "fabric": "F", "colour": "Navy", "grey_kg": 50},
                 headers=as_("stores")).json()["id"]
    assert c.post(f"/api/lots/{lot}/move", json={"stage": "dyeing"}, headers=as_("stores")).status_code == 403
    assert c.post(f"/api/lots/{lot}/move", json={"stage": "inward"}, headers=as_("manager")).status_code == 400
    assert c.post(f"/api/lots/{lot}/move", json={"stage": "dyeing", "reason": "Urgent"},
                  headers=as_("manager")).status_code == 200
    steps = c.get(f"/api/lots/{lot}").json()["steps"]
    assert [(s["stage"], s["result"]) for s in steps] == [("inward", "moved"), ("dyeing", None)]
    assert steps[0]["note"] == "Urgent"
    assert len(c.get("/api/todo/dyeing").json()["waiting"]) == 1
