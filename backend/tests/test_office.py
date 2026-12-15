"""Lists, sales orders, grey inward, lab recipes and the recipe master, with who may see and change each."""
import pytest


@pytest.fixture
def office(login):
    return login("office")


def add(client, table, name, **more):
    r = client.post(f"/api/masters/{table}", json={"name": name, **more})
    assert r.status_code == 200, r.text
    return r.json()["id"]


@pytest.fixture
def customer(office):
    return add(office, "customers", "Blue Towels")


@pytest.fixture
def chemicals(office):
    return {name: add(office, "chemicals", name, kind=kind) for name, kind in
            [("Wetting oil", "Chemical"), ("Caustic", "Chemical"), ("Salt", "Chemical"), ("Yellow X", "Dye"), ("Blue X", "Dye")]}


def order(customer, **change):
    return {"customer_id": customer, "product": "Bath towel", "shade": "Light grey", "qty_kg": "500", **change}


def lab(customer, chemicals, **change):
    return {"customer_id": customer, "shade": "Blue Bell", "fabric_type": "Double pile", "dye_type": "Reactive", "options": [
        {"dyes": [{"chemical_id": chemicals["Yellow X"], "percent": "0.13"}], "salt_gpl": "20", "soda_gpl": "4"},
        {"dyes": [{"chemical_id": chemicals["Blue X"], "percent": "0.21"}]}], **change}


def recipe(customer, chemicals, **change):
    return {"customer_id": customer, "shade": "Light grey", "card": "Colour", "baths": [
        {"temp": "60", "minutes": "20", "lines": [{"chemical_id": chemicals["Wetting oil"], "amount": "0.8", "unit": "%"},
                                                   {"chemical_id": chemicals["Caustic"], "amount": "2", "unit": "%"}]},
        {"temp": "50", "minutes": "20", "lines": [{"chemical_id": chemicals["Salt"], "amount": "20", "unit": "GPL"},
                                                   {"chemical_id": chemicals["Yellow X"], "amount": "0.022", "unit": "%"}]}], **change}


def test_lists_add_rename_and_switch_off(office, customer):
    again = office.post("/api/masters/customers", json={"name": " blue towels "})
    assert again.status_code == 400 and "already" in again.json()["error"]
    assert office.post("/api/masters/customers", json={"name": " "}).status_code == 400
    assert office.put(f"/api/masters/customers/{customer}", json={"name": "Blue Towels Ltd", "active": False}).status_code == 200
    assert office.get("/api/masters/customers").json() == [{"id": customer, "name": "Blue Towels Ltd", "active": False}]
    assert office.get("/api/masters/people").status_code == 404


def test_order_is_numbered_and_listed(office, customer):
    assert office.post("/api/orders", json=order(customer, size="83 x 144", gsm="430", cropping=True, delivery_date="2026-12-31")).status_code == 200
    office.post("/api/orders", json=order(customer))
    second, first = office.get("/api/orders").json()
    assert (first["order_no"], second["order_no"]) == ("SO-1001", "SO-1002")
    assert first["customer"] == "Blue Towels" and first["cropping"] is True and first["gsm"] == 430 and first["status"] == "Open"
    assert first["order_date"] and first["delivery_date"] == "2026-12-31"


@pytest.mark.parametrize("change, word", [({"qty_kg": "lots"}, "Quantity"), ({"qty_kg": "0"}, "Quantity"), ({"shade": ""}, "Shade"),
                                          ({"customer_id": 999}, "Customer"), ({"customer_id": ""}, "Customer"), ({"status": "Lost"}, "Status")])
def test_order_refuses_bad_values(office, customer, change, word):
    r = office.post("/api/orders", json=order(customer, **change))
    assert r.status_code == 400 and r.json()["error"].startswith(word)


def test_order_change_is_saved_and_logged(office, login, customer):
    made = office.post("/api/orders", json=order(customer)).json()["id"]
    assert office.put(f"/api/orders/{made}", json=order(customer, qty_kg="650", status="In production", order_no="SO-1001")).status_code == 200
    assert office.get("/api/orders").json()[0]["qty_kg"] == 650
    entry = login("manager").get("/api/audit", params={"group": "office"}).json()["entries"][0]
    assert entry["action"] == "order.change" and entry["label"] == "SO-1001"
    assert entry["details"] == {"Quantity (kg)": {"from": 500, "to": 650}, "Status": {"from": "Open", "to": "In production"}}
    assert office.put("/api/orders/999", json=order(customer)).status_code == 404


def test_order_number_is_used_once(office, customer):
    office.post("/api/orders", json=order(customer, order_no="A-7"))
    r = office.post("/api/orders", json=order(customer, order_no="A-7"))
    assert r.status_code == 400 and "already used" in r.json()["error"]


def test_grey_inward(office, customer):
    supplier = add(office, "suppliers", "Loom House")
    body = {"party_dc_no": "DC-10", "customer_id": customer, "supplier_id": supplier, "product": "Grey towel", "qty_kg": "165",
            "rolls": "7", "size": "83 x 144", "gsm": "430", "location": "Grey 1", "vehicle_no": "TN 39 AB 1234"}
    assert office.post("/api/inwards", json=body).status_code == 200
    row = office.get("/api/inwards").json()[0]
    assert row["grey_lot_no"] == "G-1" and row["supplier"] == "Loom House" and row["rolls"] == 7 and row["inward_date"]
    assert office.post("/api/inwards", json={**body, "rolls": "2.5"}).status_code == 400


def test_lab_options_status_and_price(office, login, customer, chemicals):
    tech = login("lab")
    made = tech.post("/api/labs", json=lab(customer, chemicals, lab_code="8946")).json()["id"]
    row = tech.get("/api/labs").json()[0]
    assert row["lab_code"] == "8946" and row["status"] == "Pending" and "price_per_kg" not in row
    assert [o["letter"] for o in row["options"]] == ["A", "B"]
    assert row["options"][0]["dyes"] == [{"chemical_id": chemicals["Yellow X"], "name": "Yellow X", "percent": 0.13}]
    assert row["options"][0]["salt_gpl"] == 20
    assert tech.post(f"/api/labs/{made}/status", json={"status": "Approved"}).status_code == 400
    assert tech.post(f"/api/labs/{made}/status", json={"status": "Approved", "picked": "C"}).status_code == 400
    assert tech.post(f"/api/labs/{made}/status", json={"status": "Approved", "picked": "B"}).status_code == 200
    assert tech.put(f"/api/labs/{made}", json=lab(customer, chemicals)).status_code == 400
    assert tech.post(f"/api/labs/{made}/price", json={"price_per_kg": "95"}).status_code == 403
    assert office.post(f"/api/labs/{made}/price", json={"price_per_kg": "95.5"}).status_code == 200
    seen = office.get("/api/labs").json()[0]
    assert seen["picked"] == "B" and seen["price_per_kg"] == 95.5
    assert tech.post(f"/api/labs/{made}/status", json={"status": "In progress"}).status_code == 200
    assert tech.get("/api/labs").json()[0]["picked"] is None
    tech.post("/api/labs", json=lab(customer, chemicals))
    assert tech.get("/api/labs").json()[0]["lab_code"] == "8947"


def test_recipe_works_out_kg_and_grams(login, customer, chemicals):
    m = login("manager")
    made = m.post("/api/recipes", json=recipe(customer, chemicals)).json()["id"]
    assert m.get("/api/recipes").json()[0]["recipe_code"] == "R-101"
    out = m.get(f"/api/recipes/{made}/quantities", params={"kg": "165"}).json()
    assert [[line["grams"] for line in bath["lines"]] for bath in out["baths"]] == [[1320, 3300], [None, 36.3]]
    out = m.get(f"/api/recipes/{made}/quantities", params={"kg": "165", "litres": "1200"}).json()
    assert out["baths"][1]["lines"][0]["grams"] == 24000
    assert m.get(f"/api/recipes/{made}/quantities", params={"kg": "heavy"}).status_code == 400


@pytest.mark.parametrize("baths", [[], [{"lines": []}], [{"lines": [{"chemical_id": 999, "amount": "1", "unit": "%"}]}], "x", [3]])
def test_recipe_refuses_empty_or_unknown_lines(login, customer, chemicals, baths):
    assert login("manager").post("/api/recipes", json=recipe(customer, chemicals, baths=baths)).status_code == 400


def test_who_may_do_what(login, office, customer, chemicals):
    tech, dyer, dryer, m = login("lab"), login("dyeing"), login("finishing"), login("manager")
    assert office.post("/api/recipes", json=recipe(customer, chemicals)).status_code == 403
    assert tech.post("/api/recipes", json=recipe(customer, chemicals)).status_code == 403
    assert m.post("/api/recipes", json=recipe(customer, chemicals)).status_code == 200
    assert dyer.get("/api/recipes").status_code == 200 and dyer.get("/api/orders").status_code == 200
    assert tech.post("/api/orders", json=order(customer)).status_code == 403
    assert dyer.get("/api/inwards").status_code == 200 and dyer.post("/api/inwards", json={}).status_code == 403
    assert dryer.get("/api/orders").status_code == 403 and dyer.get("/api/labs").status_code == 403
    assert office.post("/api/labs", json=lab(customer, chemicals)).status_code == 403
    assert office.get("/api/board").status_code == 403 and office.get("/api/todo/office").status_code == 404


def test_removing_a_person_keeps_their_orders(office, login, customer):
    office.post("/api/orders", json=order(customer))
    me = office.get("/api/me").json()["id"]
    assert login("manager").delete(f"/api/users/{me}").status_code == 200
    assert len(login("manager").get("/api/orders").json()) == 1


def test_lists_load_from_the_client_files(app, login, tmp_path):
    import openpyxl

    from app.core.database import write_transaction
    from app.services.load_lists import load_folder

    def book(name, rows):
        wb = openpyxl.Workbook()
        for row in rows:
            wb.active.append(row)
        wb.save(tmp_path / name)

    book("F_ Customer.xlsx", [["Customer Name", "Customer Type"], ["North Towels", "Company"], [" North Towels ", "Company"]])
    book("Supplier Master.xlsx", [["Link Name (Links)", "City"], ["Loom One", "Karur"]])
    book("Item Master.xlsx", [["Item Code", "Item Name", "Item Group"], ["M1", "EPSILON BLUE", "Raw Material"], ["M2", "SALT", "Raw Material"],
                              ["M3", "Milk", "Raw Material"], ["M4", "PINK DYED WITH DRYER", "Raw Material"], ["M5", "NAVY DYED", "Services"]])
    book("WAREHOUSE Master.xlsx", [["Warehouse Name", "City"], ["GREY WARE HOUSE 1", "T"], ["GREY WARE HOUSE 2", "T"]])
    book("EMPLOYEE Master.xlsx", [["ID", "First Name", "Status", "Department", "Designation", "Bank A/C No."],
                                  ["1", "M.Raju", "Active", "COLOUR", "COLOR M/C OP", "999"], ["2", "Gone", "NA", "COLOUR", "Helper", "998"],
                                  ["3", "Clerk", "Active", "ACCOUNTS", "ACCOUNTANT", "997"], ["4", "Velu", "Active", "CROPPING ", "Helper", "996"]])
    for expected in ({"customers": 1, "suppliers": 1, "chemicals": 2, "locations": 2, "operators": 2},
                     {"customers": 0, "suppliers": 0, "chemicals": 0, "locations": 0, "operators": 0}):
        with write_transaction() as conn:
            assert load_folder(conn, tmp_path)["added"] == expected
    found = login("manager").get("/api/masters/chemicals").json()
    assert login("cropping").get("/api/masters/operators").json()[0] == {"id": 1, "name": "M.Raju", "job": "COLOR M/C OP", "active": True}
    assert login("cropping").get("/api/masters/customers").status_code == 403
    assert [(c["name"], c["kind"]) for c in found] == [("EPSILON BLUE", "Dye"), ("SALT", "Chemical")]


def test_recipe_keeps_wash_steps_without_chemicals(login, customer, chemicals):
    m = login("manager")
    baths = [{"name": "RFD", "lines": [{"chemical_id": chemicals["Caustic"], "amount": "2", "unit": "%"}]}, {"name": "Hot wash", "temp": "85", "minutes": "30", "lines": []}]
    made = m.post("/api/recipes", json=recipe(customer, chemicals, baths=baths)).json()["id"]
    got = m.get(f"/api/recipes/{made}/quantities", params={"kg": "744"}).json()["baths"]
    assert [(b["name"], b["temp"], len(b["lines"])) for b in got] == [("RFD", None, 1), ("Hot wash", 85, 0)] and got[0]["lines"][0]["grams"] == 14880


def test_order_name_is_kept(office, customer):
    office.post("/api/orders", json=order(customer, order_name="Hotel General"))
    assert office.get("/api/orders").json()[0]["order_name"] == "Hotel General"
