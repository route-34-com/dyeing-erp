"""Walks batches through every stage as signed-in team accounts, including failed checks and the manager's moves."""
from datetime import datetime, timedelta, timezone

import pytest

from app.core.database import get_engine
from app.db.rows import run, scalar

DYED = {"operator": "Raju", "loading_kg": "99"}


@pytest.fixture
def teams(login):
    return {role: login(role) for role in ("office", "lab", "dyeing", "cropping", "dispatch", "manager")}


def done(c, lot, data):
    r = c.post(f"/api/lots/{lot}/done", json={"data": data})
    assert r.status_code == 200, r.text
    return r.json()["next"]


def test_whole_flow_with_redye(teams, plan):
    t = teams
    assert t["lab"].post("/api/lots", json={}).status_code == 403
    lot = plan()
    assert [x["lot_no"] for x in t["dyeing"].get("/api/todo/dyeing").json()["waiting"]] == ["L-1001"]
    assert t["dyeing"].post(f"/api/lots/{lot}/done", json={"data": {}}).status_code == 400
    assert t["dyeing"].post(f"/api/lots/{lot}/start").status_code == 200
    assert len(t["dyeing"].get("/api/todo/dyeing").json()["in_progress"]) == 1
    packed = {"result": "Pass", "packed_kg": "95", "rolls": "5", "bundles": "4", "product": "Bath towel", "size": "70 x 140"}
    for check in ("cropping", "packing", None):
        assert done(t["dyeing"], lot, DYED) == "hydro"
        assert len(t["dyeing"].get("/api/todo/dyeing").json()["waiting"]) == 1
        assert done(t["dyeing"], lot, {}) == "dryer"
        assert done(t["dyeing"], lot, {"dry_kg": "97"}) == "cropping"
        if check == "cropping":
            assert t["cropping"].post(f"/api/lots/{lot}/done", json={"data": {"result": "Fail"}}).status_code == 400
            assert done(t["cropping"], lot, {"result": "Fail", "reason": "Too light"}) == "dyeing"
            continue
        assert done(t["cropping"], lot, {"result": "Pass", "sides": "One side"}) == "packing"
        if check == "packing":
            assert done(t["dispatch"], lot, {"result": "Fail", "reason": "Oil stain"}) == "dyeing"
    assert t["dispatch"].post(f"/api/lots/{lot}/done", json={"data": {"result": "Pass", "packed_kg": "95"}}).status_code == 400
    assert done(t["dispatch"], lot, packed) == "dispatched"

    m = t["manager"]
    detail = m.get(f"/api/lots/{lot}").json()
    assert detail["stage"] is None and detail["redyes"] == 2 and len(detail["steps"]) == 14 and detail["dc_no"] == "DC-1"
    assert [s["job_no"] for s in detail["steps"] if s["stage"] == "dyeing"] == [1, 2, 3]
    assert m.get("/api/board").json()["dispatched"][0]["id"] == lot
    rep = m.get("/api/report").json()
    assert {r["reason"] for r in rep["redyes"]} == {"Too light", "Oil stain"}
    assert {s["key"]: s["done"] for s in rep["by_stage"]}["dyeing"] == 3 and "inward" not in {s["key"] for s in rep["by_stage"]}


def test_team_cannot_act_on_other_team(teams, plan):
    lot = plan()
    r = teams["lab"].post(f"/api/lots/{lot}/done", json={"data": DYED})
    assert r.status_code == 403 and r.json()["error"] == "This batch is with Supervisor now"
    assert teams["cropping"].post(f"/api/lots/{lot}/start").status_code == 403


def test_team_lists_and_manager_screens(teams, anon):
    assert teams["cropping"].get("/api/todo/cropping").status_code == 200
    assert teams["cropping"].get("/api/todo/dyeing").status_code == 403
    assert teams["manager"].get("/api/todo/dyeing").status_code == 200
    assert teams["office"].get("/api/board").status_code == 403
    assert teams["office"].get("/api/report").status_code == 403
    assert anon.get("/api/board").status_code == 401
    assert anon.post("/api/lots", json={}).status_code == 401


def test_header_cannot_pick_another_person(teams, plan):
    r = teams["lab"].post(f"/api/lots/{plan()}/done", json={"data": DYED}, headers={"X-Person": "7"})
    assert r.status_code == 403


def test_late_after_target(teams, plan):
    lot = plan()
    with get_engine().connect() as conn, conn.begin():
        run(conn, "UPDATE steps SET entered_at = ? WHERE lot_id = ?", (datetime.now(timezone.utc) - timedelta(hours=11), lot))
        assert scalar(conn, "SELECT target_hours FROM stages WHERE key = 'dyeing'") == 10
    m = teams["manager"]
    assert m.get("/api/board").json()["lots"][0]["late"] is True
    assert teams["office"].put("/api/stages/dyeing", json={"target_hours": 12}).status_code == 403
    assert m.put("/api/stages/dyeing", json={"target_hours": 12}).status_code == 200
    assert m.get("/api/board").json()["lots"][0]["late"] is False


def test_manager_moves_lot_on_board(teams, plan):
    lot, m = plan(), teams["manager"]
    assert teams["dyeing"].post(f"/api/lots/{lot}/move", json={"stage": "dryer"}).status_code == 403
    assert m.post(f"/api/lots/{lot}/move", json={"stage": "dyeing"}).status_code == 400
    assert m.post(f"/api/lots/{lot}/move", json={"stage": "lab"}).status_code == 400
    assert m.post(f"/api/lots/{lot}/move", json={"stage": "dryer", "reason": "Urgent"}).status_code == 200
    steps = m.get(f"/api/lots/{lot}").json()["steps"]
    assert [(s["stage"], s["result"]) for s in steps] == [("dyeing", "moved"), ("dryer", None)]
    assert steps[0]["note"] == "Urgent"
    assert len(teams["dyeing"].get("/api/todo/dyeing").json()["waiting"]) == 1
