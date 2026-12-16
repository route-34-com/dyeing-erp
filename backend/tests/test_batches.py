"""Planning batches: grey and order balances, the job card, cropping only when ordered, and the order closing itself."""
import pytest


def done(client, lot, **data):
    r = client.post(f"/api/lots/{lot}/done", json={"data": data})
    assert r.status_code == 200, r.text
    return r.json()["next"]


CROPPED = {"result": "Pass", "sides": "Both sides"}
PACKED = {"result": "Pass", "packed_kg": "96", "product": "Bath towel"}


def finish_all(m, lot, cropping=True):
    done(m, lot, operator="Raju", loading_kg="100")
    done(m, lot)
    assert done(m, lot) == ("cropping" if cropping else "packing")
    if cropping:
        done(m, lot, **CROPPED)
    return done(m, lot, **PACKED)


def test_batch_carries_order_grey_recipe_and_job_card(plan, login):
    lot = plan()
    got = login("dyeing").get(f"/api/lots/{lot}").json()
    assert (got["party"], got["fabric"], got["colour"], got["stage"]) == ("Test Towels", "Bath towel", "Navy", "dyeing")
    assert (got["order_no"], got["grey_lot_no"], got["recipe_code"], got["machine"], got["card"]) == ("SO-1001", "G-1", "R-101", "Colour I", "Colour")
    assert (got["litres"], got["total_litres"], got["job_type"], got["finish"]) == (600, 600, "Reactive", "Cropping")
    assert [line["grams"] for line in got["job"][0]["lines"]] == [1000, 12000]


def test_grey_and_order_balances_follow_batches(plan, login):
    m = login("manager")
    lot = plan(grey_kg=60, rolls=3)
    grey, order = m.get("/api/inwards").json()[0], m.get("/api/orders").json()[0]
    assert (grey["balance_kg"], grey["balance_rolls"]) == (40, 2)
    assert order["planned_kg"] == 60 and order["delivered_kg"] == 0 and order["status"] == "In production"
    detail = m.get(f"/api/lots/{lot}").json()
    body = {"order_id": order["id"], "inward_id": grey["id"], "recipe_id": detail["recipe_id"], "machine_id": detail["machine_id"], "rolls": 1}
    over = m.post("/api/lots", json={**body, "grey_kg": 41})
    assert over.status_code == 400 and "only 40 kg and 2 rolls left" in over.json()["error"]
    assert m.post("/api/lots", json={**body, "grey_kg": 1, "rolls": 3}).status_code == 400
    less = {"party_dc_no": "DC1", "customer_id": grey["customer_id"], "items": [{"product": "Bath towel"}], "qty_kg": 50, "rolls": 5}
    assert m.put(f"/api/inwards/{grey['id']}", json=less).status_code == 400


def test_grey_of_another_customer_is_refused(plan, login):
    m = login("manager")
    detail = m.get(f"/api/lots/{plan()}").json()
    other = m.post("/api/masters/customers", json={"name": "Other"}).json()["id"]
    grey = m.post("/api/inwards", json={"party_dc_no": "X", "customer_id": other, "items": [{"product": "T"}], "qty_kg": 50, "rolls": 2}).json()["id"]
    r = m.post("/api/lots", json={"order_id": detail["order_id"], "inward_id": grey, "recipe_id": detail["recipe_id"],
                                  "machine_id": detail["machine_id"], "grey_kg": 10, "rolls": 1})
    assert r.status_code == 400 and "another customer" in r.json()["error"]


@pytest.mark.parametrize("change", [{"grey_kg": "abc"}, {"grey_kg": 0}, {"rolls": "1.5"}, {"machine_id": 999}, {"recipe_id": None}])
def test_plan_refuses_bad_values(plan, login, change):
    with pytest.raises(AssertionError, match="error"):
        plan(**change)


def test_job_card_is_corrected_only_while_dyeing(plan, login):
    lot, dyer = plan(), login("dyeing")
    assert dyer.put(f"/api/lots/{lot}/job", json={"grams": [["1050", "12000"]]}).status_code == 200
    assert dyer.get(f"/api/lots/{lot}").json()["job"][0]["lines"][0]["grams"] == 1050
    assert login("manager").get("/api/audit", params={"group": "lot"}).json()["entries"][0]["details"] == {"Wetting oil": {"from": 1000, "to": 1050}}
    assert dyer.put(f"/api/lots/{lot}/job", json={"grams": [["1"]]}).status_code == 400
    assert dyer.put(f"/api/lots/{lot}/job", json={"grams": [["lots", "2"]]}).status_code == 400
    assert login("dispatch").put(f"/api/lots/{lot}/job", json={"grams": [["1", "2"]]}).status_code == 403
    done(dyer, lot, operator="Raju", loading_kg="100")
    assert dyer.put(f"/api/lots/{lot}/job", json={"grams": [["1", "2"]]}).status_code == 400


@pytest.mark.parametrize("finish", ["Packing", "Cropping", "Shearing"])
def test_order_is_delivered_when_its_batches_have_left(plan, login, finish):
    m, lot = login("manager"), plan(finish=finish)
    assert finish_all(m, lot, finish != "Packing") == "dispatched"
    assert m.get(f"/api/lots/{lot}").json()["dc_no"] == "DC-1"
    order = m.get("/api/orders").json()[0]
    assert order["status"] == "Delivered" and order["delivered_kg"] == 100


def test_order_stays_open_until_enough_is_delivered(plan, login):
    m, lot = login("manager"), plan(grey_kg=50, rolls=2)
    finish_all(m, lot)
    assert m.get("/api/orders").json()[0]["status"] == "In production"


def test_dashboard_shows_work_before_the_floor(plan, login):
    m = login("manager")
    plan(grey_kg=60, rolls=3)
    customer = m.get("/api/orders").json()[0]["customer_id"]
    order = {"customer_id": customer, "product": "T", "shade": "Red", "qty_kg": 500}
    assert m.post("/api/orders", json={**order, "delivery_date": "2020-01-01"}).status_code == 200
    assert m.post("/api/orders", json={**order, "status": "Cancelled"}).status_code == 200
    lab = {"customer_id": customer, "shade": "Red", "fabric_type": "Single pile", "dye_type": "Reactive"}
    first, _ = [m.post("/api/labs", json=lab).json()["id"] for _ in range(2)]
    m.post(f"/api/labs/{first}/status", json={"status": "Sent to buyer"})
    assert m.get("/api/dashboard").json()["before_floor"] == {
        "orders_open": 2, "kg_to_plan": 540, "grey_kg": 40, "labs_open": 1, "labs_with_buyer": 1, "orders_overdue": 1}


def test_lot_card_has_what_the_paper_card_has(plan, login):
    got = login("dyeing").get(f"/api/lots/{plan(grey_kg=60, rolls=3)}").json()
    assert {k: got[k] for k in ("order_name", "gsm", "supplier", "party_dc_no", "balance_kg", "balance_rolls")} == {
        "order_name": None, "gsm": None, "supplier": None, "party_dc_no": "DC1", "balance_kg": 40, "balance_rolls": 2}
