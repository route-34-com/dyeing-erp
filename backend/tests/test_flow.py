"""Walks lots through every stage as signed-in team accounts, including a failed QC and the manager's moves."""
from datetime import datetime, timedelta, timezone

import pytest

from app.core.database import get_engine
from app.db.rows import run, scalar

FILL = {
    "inward": {"weighed_kg": "99"}, "lab": {"recipe_no": "R1", "shade": "Matched first time"},
    "dyeing": {"machine": "Jet 1"}, "finishing": {"process": "Stenter"}, "dispatch": {"dc_no": "DC1", "packed_kg": "95"},
}
LOT = {"party": "P", "fabric": "F", "colour": "Navy", "grey_kg": 100}


@pytest.fixture
def teams(login):
    return {role: login(role) for role in ("stores", "lab", "dyeing", "finishing", "qc", "dispatch", "manager")}


def done(c, lot, data):
    r = c.post(f"/api/lots/{lot}/done", json={"data": data})
    assert r.status_code == 200, r.text
    return r.json()["next"]


def test_whole_flow_with_redye(teams):
    t = teams
    assert t["lab"].post("/api/lots", json=LOT).status_code == 403
    lot = t["stores"].post("/api/lots", json=LOT).json()["id"]
    assert [x["lot_no"] for x in t["stores"].get("/api/todo/stores").json()["waiting"]] == ["L-1001"]

    assert t["stores"].post(f"/api/lots/{lot}/done", json={"data": {}}).status_code == 400
    assert t["stores"].post(f"/api/lots/{lot}/start").status_code == 200
    assert len(t["stores"].get("/api/todo/stores").json()["in_progress"]) == 1
    assert done(t["stores"], lot, FILL["inward"]) == "lab"
    assert len(t["lab"].get("/api/todo/lab").json()["waiting"]) == 1
    assert done(t["lab"], lot, FILL["lab"]) == "dyeing"
    assert done(t["dyeing"], lot, FILL["dyeing"]) == "finishing"
    assert done(t["finishing"], lot, FILL["finishing"]) == "qc"
    assert t["qc"].post(f"/api/lots/{lot}/done", json={"data": {"result": "Fail"}}).status_code == 400
    assert done(t["qc"], lot, {"result": "Fail", "reason": "Too light"}) == "dyeing"
    assert done(t["dyeing"], lot, FILL["dyeing"]) == "finishing"
    assert done(t["finishing"], lot, FILL["finishing"]) == "qc"
    assert done(t["qc"], lot, {"result": "Pass"}) == "dispatch"
    assert done(t["manager"], lot, FILL["dispatch"]) == "dispatched"

    m = t["manager"]
    detail = m.get(f"/api/lots/{lot}").json()
    assert detail["stage"] is None and detail["redyes"] == 1 and len(detail["steps"]) == 9
    assert m.get("/api/board").json()["dispatched"][0]["id"] == lot
    rep = m.get("/api/report").json()
    assert rep["redyes"][0]["reason"] == "Too light"
    assert {s["key"]: s["done"] for s in rep["by_stage"]}["dyeing"] == 2


def test_team_cannot_act_on_other_team(teams):
    lot = teams["stores"].post("/api/lots", json=LOT).json()["id"]
    r = teams["lab"].post(f"/api/lots/{lot}/done", json={"data": FILL["inward"]})
    assert r.status_code == 403 and r.json()["error"] == "This lot is with Stores now"
    assert teams["lab"].post(f"/api/lots/{lot}/start").status_code == 403


def test_team_lists_and_manager_screens(teams, anon):
    assert teams["lab"].get("/api/todo/lab").status_code == 200
    assert teams["lab"].get("/api/todo/stores").status_code == 403
    assert teams["manager"].get("/api/todo/stores").status_code == 200
    assert teams["stores"].get("/api/board").status_code == 403
    assert teams["stores"].get("/api/report").status_code == 403
    assert anon.get("/api/board").status_code == 401
    assert anon.post("/api/lots", json=LOT).status_code == 401


def test_header_cannot_pick_another_person(teams):
    lot = teams["stores"].post("/api/lots", json=LOT).json()["id"]
    r = teams["lab"].post(f"/api/lots/{lot}/done", json={"data": FILL["inward"]}, headers={"X-Person": "7"})
    assert r.status_code == 403


def test_late_after_target(teams):
    lot = teams["stores"].post("/api/lots", json={**LOT, "grey_kg": 50}).json()["id"]
    with get_engine().connect() as conn, conn.begin():
        run(conn, "UPDATE steps SET entered_at = ? WHERE lot_id = ?", (datetime.now(timezone.utc) - timedelta(hours=3), lot))
        assert scalar(conn, "SELECT target_hours FROM stages WHERE key = 'inward'") == 2
    m = teams["manager"]
    assert m.get("/api/board").json()["lots"][0]["late"] is True
    assert teams["stores"].put("/api/stages/inward", json={"target_hours": 5}).status_code == 403
    assert m.put("/api/stages/inward", json={"target_hours": 5}).status_code == 200
    assert m.get("/api/board").json()["lots"][0]["late"] is False


def test_manager_moves_lot_on_board(teams):
    lot = teams["stores"].post("/api/lots", json={**LOT, "grey_kg": 50}).json()["id"]
    m = teams["manager"]
    assert teams["stores"].post(f"/api/lots/{lot}/move", json={"stage": "dyeing"}).status_code == 403
    assert m.post(f"/api/lots/{lot}/move", json={"stage": "inward"}).status_code == 400
    assert m.post(f"/api/lots/{lot}/move", json={"stage": "dyeing", "reason": "Urgent"}).status_code == 200
    steps = m.get(f"/api/lots/{lot}").json()["steps"]
    assert [(s["stage"], s["result"]) for s in steps] == [("inward", "moved"), ("dyeing", None)]
    assert steps[0]["note"] == "Urgent"
    assert len(teams["dyeing"].get("/api/todo/dyeing").json()["waiting"]) == 1
