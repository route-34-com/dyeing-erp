from fastapi import APIRouter, Body

from app.api.deps import Conn, allowed
from app.core.errors import HttpError
from app.services import records
from app.services.permissions import can

router = APIRouter(prefix="/api")


def known_list(kind: str) -> str:
    if kind not in records.LISTS:
        raise HttpError(404, "No such list")
    return kind


@router.get("/masters/operators")
def operators(_: allowed("lots.view"), conn: Conn):
    return records.list_names(conn, "operators")


@router.get("/masters/products")
def products(_: allowed("lots.view"), conn: Conn):
    return records.list_names(conn, "products")


@router.get("/masters/{kind}")
def names(kind: str, _: allowed("masters.view"), conn: Conn):
    return records.list_names(conn, known_list(kind))


@router.post("/masters/{kind}")
def add_name(kind: str, person: allowed("masters.edit"), conn: Conn, body: dict = Body(...)):
    return {"id": records.save_name(conn, known_list(kind), body, person)}


@router.put("/masters/{kind}/{entry_id}")
def change_name(kind: str, entry_id: int, person: allowed("masters.edit"), conn: Conn, body: dict = Body(...)):
    return {"id": records.save_name(conn, known_list(kind), body, person, entry_id)}


@router.get("/orders")
def orders(person: allowed("orders.view"), conn: Conn):
    found = records.list_records(conn, "order")
    if not can(person["role"], "prices.view"):
        for row in found:
            del row["price_per_kg"], row["extra_per_kg"]
    return found


@router.get("/labs/orders")
def orders_for_lab(_: allowed("labs.edit"), conn: Conn):
    """Open orders a lab recipe can be made for, with only what the lab needs."""
    keys = ("id", "order_no", "customer_id", "customer", "shade", "pantone_no", "customer_ref")
    return [{k: row[k] for k in keys} for row in records.list_records(conn, "order") if row["status"] in ("Open", "In production")]


@router.post("/orders")
def add_order(person: allowed("orders.edit"), conn: Conn, body: dict = Body(...)):
    return {"id": records.save_record(conn, "order", body, person)}


@router.put("/orders/{record_id}")
def change_order(record_id: int, person: allowed("orders.edit"), conn: Conn, body: dict = Body(...)):
    return {"id": records.save_record(conn, "order", body, person, record_id)}


@router.get("/inwards")
def inwards(_: allowed("inwards.view"), conn: Conn):
    return records.list_records(conn, "inward")


@router.post("/inwards")
def add_inward(person: allowed("inwards.edit"), conn: Conn, body: dict = Body(...)):
    return {"id": records.save_record(conn, "inward", body, person)}


@router.put("/inwards/{record_id}")
def change_inward(record_id: int, person: allowed("inwards.edit"), conn: Conn, body: dict = Body(...)):
    return {"id": records.save_record(conn, "inward", body, person, record_id)}


@router.get("/labs")
def labs(person: allowed("labs.view"), conn: Conn):
    found = records.list_records(conn, "lab")
    if not can(person["role"], "labs.price"):
        for row in found:
            row.pop("price_per_kg")
    return found


@router.post("/labs")
def add_lab(person: allowed("labs.edit"), conn: Conn, body: dict = Body(...)):
    return {"id": records.save_record(conn, "lab", body, person)}


@router.put("/labs/{record_id}")
def change_lab(record_id: int, person: allowed("labs.edit"), conn: Conn, body: dict = Body(...)):
    return {"id": records.save_record(conn, "lab", body, person, record_id)}


@router.post("/labs/{record_id}/status")
def lab_status(record_id: int, person: allowed("labs.status"), conn: Conn, body: dict = Body(...)):
    records.set_lab_status(conn, record_id, body, person)
    return {"ok": True}


@router.post("/labs/{record_id}/price")
def lab_price(record_id: int, person: allowed("labs.price"), conn: Conn, body: dict = Body(...)):
    records.set_lab_price(conn, record_id, body, person)
    return {"ok": True}


@router.get("/recipes")
def recipes(_: allowed("recipes.pick"), conn: Conn):
    return records.list_records(conn, "recipe")


@router.post("/recipes")
def add_recipe(person: allowed("recipes.edit"), conn: Conn, body: dict = Body(...)):
    return {"id": records.save_record(conn, "recipe", body, person)}


@router.put("/recipes/{record_id}")
def change_recipe(record_id: int, person: allowed("recipes.edit"), conn: Conn, body: dict = Body(...)):
    return {"id": records.save_record(conn, "recipe", body, person, record_id)}


@router.get("/recipes/{record_id}/quantities")
def recipe_quantities(record_id: int, _: allowed("recipes.pick"), conn: Conn, kg: str = "", litres: str = ""):
    return records.quantities(conn, record_id, kg, litres)
