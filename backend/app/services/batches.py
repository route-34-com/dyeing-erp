"""Batches: planning one from an order, grey stock and a recipe, and the job card its dyeing follows."""
import json
from datetime import datetime, timezone

from sqlalchemy import Connection

from app.core.errors import HttpError
from app.core.values import number
from app.db.rows import insert_row, one, rows, scalar, update_row
from app.services.audit import record
from app.services.records import clean_field, get_record, grey_taken, next_code, quantities

LOT_CODE = {"table": "lots", "code": "lot_no", "prefix": "L-", "first": 1001}
FIELDS = [
    {"key": "order_id", "label": "Sales order", "type": "ref", "table": "sales_orders", "required": True},
    {"key": "inward_id", "label": "Grey lot", "type": "ref", "table": "grey_inwards", "required": True},
    {"key": "recipe_id", "label": "Recipe", "type": "ref", "table": "recipes", "required": True},
    {"key": "machine_id", "label": "Machine", "type": "ref", "table": "machines", "required": True},
    {"key": "grey_kg", "label": "Batch weight (kg)", "type": "number", "required": True},
    {"key": "rolls", "label": "Rolls taken", "type": "whole", "required": True},
    {"key": "litres", "label": "Water (litres)", "type": "number"},
    {"key": "roll_list", "label": "Roll numbers"},
]
DELIVERED_SHARE = 0.95


def plan(conn: Connection, body: dict, person: dict) -> int:
    """Take grey for an order, work out its job card and send the batch to dyeing."""
    data = {f["key"]: clean_field(conn, f, body.get(f["key"])) for f in FIELDS}
    order, grey = get_record(conn, "order", data["order_id"]), get_record(conn, "inward", data["inward_id"])
    recipe = get_record(conn, "recipe", data["recipe_id"])
    machine = one(conn, "SELECT name, litres FROM machines WHERE id = ?", (data["machine_id"],))
    if order["status"] in ("Delivered", "Cancelled"):
        raise HttpError(400, f"Order {order['order_no']} is {order['status'].lower()}")
    if grey["customer_id"] != order["customer_id"]:
        raise HttpError(400, "That grey lot belongs to another customer")
    kg, rolls = grey_taken(conn, grey["id"])
    if data["grey_kg"] > grey["qty_kg"] - kg + 0.001 or data["rolls"] > grey["rolls"] - rolls:
        raise HttpError(400, f"Grey lot {grey['grey_lot_no']} has only {grey['qty_kg'] - kg:g} kg and {grey['rolls'] - rolls} rolls left")
    data["litres"] = data["litres"] or machine["litres"]
    customer = scalar(conn, "SELECT name FROM customers WHERE id = ?", (order["customer_id"],))
    lot_no = next_code(conn, LOT_CODE)
    job = quantities(conn, recipe["id"], data["grey_kg"], data["litres"])["baths"]
    now = datetime.now(timezone.utc)
    lot_id = insert_row(conn, "lots", {
        **data, "lot_no": lot_no, "party": customer, "fabric": order["product"], "colour": order["shade"],
        "due_date": order["delivery_date"], "cropping": bool(order["cropping"]), "card": recipe["card"],
        "job": json.dumps(job, ensure_ascii=False), "stage": "dyeing", "created_at": now})
    insert_row(conn, "steps", {"lot_id": lot_id, "stage": "dyeing", "entered_at": now})
    if order["status"] == "Open":
        update_row(conn, "sales_orders", order["id"], {"status": "In production"})
    record(conn, person, "lot.create", "lot", lot_id, lot_no, {
        "order": order["order_no"], "party": customer, "colour": order["shade"], "grey_lot": grey["grey_lot_no"],
        "grey_kg": data["grey_kg"], "rolls": data["rolls"], "recipe": recipe["recipe_code"], "machine": machine["name"]}, person["ip"])
    return lot_id


def change_job(conn: Connection, lot_id: int, body: dict, person: dict) -> None:
    """Correct the grams on a job card while the batch is being dyed."""
    lot = one(conn, "SELECT lot_no, stage, job FROM lots WHERE id = ?", (lot_id,))
    if not lot:
        raise HttpError(404, "Batch not found")
    if lot["stage"] != "dyeing":
        raise HttpError(400, "The job card can be changed only while the batch is in dyeing")
    job, given = json.loads(lot["job"]), body.get("grams")
    if not isinstance(given, list) or [len(b) if isinstance(b, list) else -1 for b in given] != [len(b["lines"]) for b in job]:
        raise HttpError(400, "The job card could not be read")
    changes = {}
    for bath, amounts in zip(job, given):
        for line, raw in zip(bath["lines"], amounts):
            grams = number(raw, line["name"]) if str(raw if raw is not None else "").strip() else None
            if grams != line["grams"]:
                changes[line["name"]] = {"from": line["grams"], "to": grams}
                line["grams"] = grams
    if changes:
        update_row(conn, "lots", lot_id, {"job": json.dumps(job, ensure_ascii=False)})
        record(conn, person, "lot.job", "lot", lot_id, lot["lot_no"], changes, person["ip"])


def close_order(conn: Connection, lot_id: int) -> None:
    """Mark the order delivered once its batches cover it and all have left."""
    order = one(conn, "SELECT o.id, o.qty_kg, o.status FROM sales_orders o JOIN lots l ON l.order_id = o.id WHERE l.id = ?", (lot_id,))
    if not order or order["status"] != "In production":
        return
    batches = rows(conn, "SELECT grey_kg, stage FROM lots WHERE order_id = ?", (order["id"],))
    if all(b["stage"] is None for b in batches) and sum(b["grey_kg"] for b in batches) >= order["qty_kg"] * DELIVERED_SHARE:
        update_row(conn, "sales_orders", order["id"], {"status": "Delivered"})
