"""The New lot and Done forms refuse values that are not real numbers or dates."""
import pytest

LOT = {"party": "P", "fabric": "F", "colour": "Navy", "grey_kg": 100}


@pytest.mark.parametrize("change, label", [
    ({"grey_kg": "abc"}, "Grey weight (kg)"), ({"grey_kg": "nan"}, "Grey weight (kg)"),
    ({"grey_kg": "99999999999"}, "Grey weight (kg)"), ({"rolls": "5.5"}, "Rolls"), ({"rolls": "many"}, "Rolls"),
    ({"due_date": "next week"}, "Due date"),
])
def test_new_lot_refuses_bad_values_with_a_message(login, change, label):
    r = login("stores").post("/api/lots", json={**LOT, **change})
    assert r.status_code == 400 and r.json()["error"].startswith(label)


def test_new_lot_keeps_due_date(login):
    s = login("stores")
    lot = s.post("/api/lots", json={**LOT, "rolls": "7", "due_date": "2026-12-31"}).json()["id"]
    detail = s.get(f"/api/lots/{lot}").json()
    assert detail["due_date"] == "2026-12-31" and detail["rolls"] == 7


@pytest.mark.parametrize("data", [{"weighed_kg": "banana"}, {"weighed_kg": "-5"}, {"weighed_kg": "99", "rolls": "2.5"}])
def test_done_refuses_bad_numbers(login, data):
    s = login("stores")
    lot = s.post("/api/lots", json=LOT).json()["id"]
    assert s.post(f"/api/lots/{lot}/done", json={"data": data}).status_code == 400
    assert s.get(f"/api/lots/{lot}").json()["stage"] == "inward"
