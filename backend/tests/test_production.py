"""Shade checks during dyeing, and the production report: 9 am to 9 am days, shifts, machines, types and re-process."""
from datetime import datetime, timedelta

import pytest

from app.core.clock import IST
from app.core.database import get_engine
from app.db.rows import run
from app.services.production import production_today, shift_of

DYED = {"operator": "Raju", "loading_kg": "90", "supervisor": "Elango"}


def done(client, lot, **data):
    r = client.post(f"/api/lots/{lot}/done", json={"data": data})
    assert r.status_code == 200, r.text


def unload_at(lot, stage, when, hours=10):
    with get_engine().connect() as conn, conn.begin():
        run(conn, "UPDATE steps SET started_at = ?, finished_at = ? WHERE lot_id = ? AND stage = ?", (when - timedelta(hours=hours), when, lot, stage))


@pytest.mark.parametrize("at, day, shift", [("2026-12-14T09:00:00+05:30", 14, "Day"), ("2026-12-14T20:59:00+05:30", 14, "Day"),
                                            ("2026-12-14T21:00:00+05:30", 14, "Night"), ("2026-12-15T08:30:00+05:30", 14, "Night")])
def test_night_shift_belongs_to_the_day_it_started(at, day, shift):
    got = shift_of(at)
    assert (got[0].day, got[1]) == (day, shift)


def test_shade_check_records_every_addition(plan, login):
    lot, dyer, m = plan(), login("dyeing"), login("manager")
    oil = m.get("/api/masters/chemicals").json()[0]["id"]
    url = f"/api/lots/{lot}/shade-check"
    assert dyer.post(url, json={"matches": "no"}).status_code == 400
    assert dyer.post(url, json={"matches": False}).status_code == 400
    assert dyer.post(url, json={"matches": False, "additions": [{"chemical_id": oil}]}).status_code == 400
    assert dyer.post(url, json={"matches": False, "additions": [{"chemical_id": oil, "percent": "0.05"}]}).status_code == 200
    assert dyer.get("/api/todo/dyeing").json()["waiting"][0]["shade_ok"] is False
    assert dyer.post(url, json={"matches": True}).status_code == 200
    first, second = dyer.get(f"/api/lots/{lot}").json()["checks"]
    assert first["additions"] == [{"chemical_id": oil, "name": "Wetting oil", "percent": 0.05, "grams": 50}] and first["by_name"] == "Dyeing"
    assert second["matches"] is True
    assert login("cropping").post(url, json={"matches": True}).status_code == 403
    done(dyer, lot, **DYED)
    assert dyer.post(url, json={"matches": True}).status_code == 400


def test_day_sheet_has_machines_types_shifts_and_the_month_before(plan, login):
    m = login("manager")
    lot, other = plan(grey_kg=90, rolls=4), plan(grey_kg=60, rolls=3)
    idle = m.post("/api/masters/machines", json={"name": "Colour II"}).json()["id"]
    m.post("/api/masters/machines", json={"name": "Fong's", "unit": "White"})
    done(m, lot, **DYED, extra_operator="Suresh", extra_pay="Half day")
    done(m, lot)
    done(m, lot, dry_kg="88")
    done(m, other, operator="Anand", loading_kg="60", supervisor="Navin")
    unload_at(lot, "dyeing", datetime(2026, 12, 15, 8, 30, tzinfo=IST))
    unload_at(lot, "hydro", datetime(2026, 12, 15, 8, 40, tzinfo=IST), 1)
    unload_at(lot, "dryer", datetime(2026, 12, 15, 10, 0, tzinfo=IST), 1)
    unload_at(other, "dyeing", datetime(2026, 12, 13, 18, 0, tzinfo=IST))
    out = m.get("/api/production", params={"day": "2026-12-14"}).json()
    job, = out["jobs"]
    assert (job["job_no"], job["lot_no"], job["kg"], job["hours"], job["shift"], job["operator"]) == (1, "L-1001", 90, 10, "Night", "Raju")
    assert [(x["name"], x["kg"]) for x in out["machines"]] == [("Colour I", 90), ("Colour II", 0)] and out["machines"][1]["id"] == idle
    assert [(x["types"]["Reactive"], x["total"]) for x in out["summary"]] == [(90, 90), (60, 60), (150, 150)]
    assert out["shifts"][1] == {"shift": "Night", "supervisors": ["Elango"], "dyed_kg": 90, "hydro_kg": 90, "dryer_kg": 0}
    assert out["extra"][0]["extra_operator"] == "Suresh" and out["extra"][0]["shift"] == "Night"
    assert m.get("/api/production", params={"day": "2026-12-15"}).json()["shifts"][0]["dryer_kg"] == 88
    assert m.get("/api/production", params={"day": "2026-12-14", "unit": "White"}).json()["jobs"] == []
    month = m.get("/api/production/month", params={"month": "2026-12"}).json()
    assert month["total"]["total"] == 150 and month["total"]["dryer_kg"] == 88
    assert month["extra"] == [{"name": "Suresh", "batches": 1, "half_days": 1, "full_days": 0}]
    for role in ("office", "dyeing"):
        assert login(role).get("/api/production").status_code == 403
    assert m.get("/api/production", params={"unit": "Blue"}).status_code == 400 and m.get("/api/production", params={"day": "x"}).status_code == 400


def test_reprocess_is_kept_out_of_the_total(plan, login):
    m, lot = login("manager"), plan(finish="Packing")
    for _ in range(2):
        done(m, lot, **DYED)
        done(m, lot)
        done(m, lot)
        done(m, lot, result="Fail", reason="Too light")
    m.post(f"/api/lots/{lot}/start")
    today = m.get("/api/production").json()
    assert today["summary"][0]["total"] == 90 and today["summary"][0]["reprocess"] == 90 and today["machines"][0]["kg"] == 180
    assert [(j["reprocess"], j["unloaded_at"] is None) for j in today["jobs"]] == [(False, False), (True, False), (True, True)]
    assert today["day"] == production_today().isoformat()
