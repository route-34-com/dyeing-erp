"""Batches: planning one from an order, grey stock and a recipe, and the job card its dyeing follows."""
import json
from datetime import datetime, timezone

from sqlalchemy import Connection

from app.core.errors import HttpError
from app.core.values import number
from app.db.rows import insert_row, one, rows, scalar, update_row
from app.flow import next_job_no, open_step
from app.services.audit import record
from app.services.records import as_list, chemical, clean_field, get_record, grey_taken, next_code, quantities

LOT_CODE = {"table": "lots", "code": "lot_no", "prefix": "L-", "first": 1001}
FIELDS = [
    {"key": "order_id", "label": "Sales order", "type": "ref", "table": "sales_orders", "required": True},
    {"key": "inward_id", "label": "Grey lot", "type": "ref", "table": "grey_inwards", "required": True},
    {"key": "recipe_id", "label": "Recipe", "type": "ref", "table": "recipes", "required": True},
    {"key": "machine_id", "label": "Machine", "type": "ref", "table": "machines", "required": True},
    {"key": "grey_kg", "label": "Batch weight (kg)", "type": "number", "required": True},
    {"key": "rolls", "label": "Rolls taken", "type": "whole", "required": True},
]
DELIVERED_SHARE = 0.95


def plan(conn: Connection, body: dict, person: dict) -> int:
    """Take grey for an order, work out its job card and send the batch to dyeing."""
    data = {f["key"]: clean_field(conn, f, body.get(f["key"])) for f in FIELDS}
    order, grey = get_record(conn, "order", data["order_id"]), get_record(conn, "inward", data["inward_id"])
    recipe = get_record(conn, "recipe", data["recipe_id"])
    machine = one(conn, "SELECT name FROM machines WHERE id = ?", (data["machine_id"],))
    if order["status"] in ("Delivered", "Cancelled"):
        raise HttpError(400, f"Order {order['order_no']} is {order['status'].lower()}")
    if grey["customer_id"] != order["customer_id"]:
        raise HttpError(400, "That grey lot belongs to another customer")
    kg, rolls = grey_taken(conn, grey["id"])
    if data["grey_kg"] > grey["qty_kg"] - kg + 0.001 or data["rolls"] > grey["rolls"] - rolls:
        raise HttpError(400, f"Grey lot {grey['grey_lot_no']} has only {grey['qty_kg'] - kg:g} kg and {grey['rolls'] - rolls} rolls left")
    customer = scalar(conn, "SELECT name FROM customers WHERE id = ?", (order["customer_id"],))
    lot_no = next_code(conn, LOT_CODE)
    card = quantities(conn, recipe["id"], data["grey_kg"])
    now = datetime.now(timezone.utc)
    lot_id = insert_row(conn, "lots", {
        **data, "lot_no": lot_no, "party": customer, "fabric": order["product"], "colour": order["shade"],
        "due_date": order["delivery_date"], "finish": order["finish"],
        "cropping": order["finish"] != "Packing", "card": recipe["card"], "job_type": recipe["job_type"], "litres": card["litres"],
        "job": json.dumps(card["baths"], ensure_ascii=False), "stage": "dyeing", "created_at": now})
    insert_row(conn, "steps", {"lot_id": lot_id, "stage": "dyeing", "entered_at": now, "job_no": next_job_no(conn)})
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


def check_shade(conn: Connection, lot_id: int, body: dict, person: dict) -> int:
    """Record the cutting taken after salt and soda: does the shade match, and what was added."""
    step = open_step(conn, lot_id)
    if step["stage"] != "dyeing":
        raise HttpError(400, "The shade is checked only while the batch is in dyeing")
    if not isinstance(body.get("matches"), bool):
        raise HttpError(400, "Say whether the shade matches")
    kg = scalar(conn, "SELECT grey_kg FROM lots WHERE id = ?", (lot_id,))
    additions = []
    for line in as_list(body.get("additions") or [], "Additions"):
        item = chemical(conn, line.get("chemical_id"))
        percent = clean_field(conn, {"label": f"% of {item['name']}", "type": "number"}, line.get("percent"))
        grams = clean_field(conn, {"label": f"Grams of {item['name']}", "type": "number"}, line.get("grams"))
        if not percent and not grams:
            raise HttpError(400, f"Type the % or the grams of {item['name']}")
        additions.append({**item, "percent": percent, "grams": grams or round(percent * kg * 10, 1)})
    note = str(body.get("note") or "").strip()[:200]
    if not body["matches"] and not additions and not note:
        raise HttpError(400, "Enter what is added, or write a note")
    made = insert_row(conn, "shade_checks", {
        "lot_id": lot_id, "step_id": step["id"], "person_id": person["id"], "matches": body["matches"],
        "additions": json.dumps(additions, ensure_ascii=False), "note": note, "at": datetime.now(timezone.utc)})
    added = {a["name"]: f"{a['percent']:g} % · {a['grams']:g} g" if a["percent"] else f"{a['grams']:g} g" for a in additions}
    record(conn, person, "lot.shade", "lot", lot_id, step["lot_no"],
           {"Shade matches": "Yes" if body["matches"] else "No", **added, **({"Note": note} if note else {})}, person["ip"])
    return made


def close_order(conn: Connection, lot_id: int) -> None:
    """Mark the order delivered once its batches cover it and all have left."""
    order = one(conn, "SELECT o.id, o.qty_kg, o.status FROM sales_orders o JOIN lots l ON l.order_id = o.id WHERE l.id = ?", (lot_id,))
    if not order or order["status"] != "In production":
        return
    batches = rows(conn, "SELECT grey_kg, stage FROM lots WHERE order_id = ?", (order["id"],))
    if all(b["stage"] is None for b in batches) and sum(b["grey_kg"] for b in batches) >= order["qty_kg"] * DELIVERED_SHARE:
        update_row(conn, "sales_orders", order["id"], {"status": "Delivered"})
