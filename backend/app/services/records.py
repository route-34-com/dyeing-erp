"""The work before the floor: lists, sales orders, grey inward, lab recipes and the recipe master."""
import json
import re
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import Connection

from app.core.clock import ist_today
from app.core.errors import HttpError
from app.core.values import iso_date, number
from app.db.rows import insert_row, one, rows, run, scalar, update_row
from app.services.audit import record

CHEMICAL_KINDS = ["Chemical", "Dye"]
ORDER_STATUS = ["Open", "In production", "Delivered", "Cancelled"]
LAB_STATUS = ["Pending", "In progress", "Sent to buyer", "Approved", "Rejected"]
FABRIC_TYPES = ["Single pile", "Double pile", "Waffle / honey comb", "Gada / blanket", "Double / four cloth"]
DYE_TYPES = ["Reactive", "Vat"]
JOB_TYPES = [*DYE_TYPES, "White", "Washing", "Bio wash"]
MACHINE_UNITS = ["Colour", "White"]
SUPPLIER_KINDS = ["Weaving", "Chemical"]
SHADE_KINDS = ["Shade", "Pantone", "Customer reference"]
FINISHES = ["Packing", "Cropping", "Shearing"]
WATER_PER_KG = 6
GST_NO = re.compile(r"[0-9]{2}[A-Z0-9]{13}")
UNITS = ["%", "GPL"]
LETTERS = "ABCDEFGHIJ"
LAB_CHEMICALS = {"salt_gpl": "Salt (GPL)", "soda_gpl": "Soda ash (GPL)", "caustic_pct": "Caustic %", "hydrose_pct": "Hydrose %"}

CONTACT = [{"key": "address", "label": "Address"}, {"key": "gst_no", "label": "GST no.", "type": "gst"},
           {"key": "contact", "label": "Contact person"}, {"key": "phone", "label": "Phone"}]
LISTS = {
    "customers": {"entity": "customer", "fields": CONTACT},
    "suppliers": {"entity": "supplier", "fields": [{"key": "kind", "label": "Type", "options": SUPPLIER_KINDS}, *CONTACT]},
    "products": {"entity": "product", "fields": []},
    "chemicals": {"entity": "chemical", "fields": [{"key": "kind", "label": "Type", "options": CHEMICAL_KINDS, "default": "Chemical"}]},
    "machines": {"entity": "machine", "fields": [{"key": "unit", "label": "Unit", "options": MACHINE_UNITS, "default": "Colour"},
                                                  {"key": "capacity_kg", "label": "Capacity (kg)", "type": "number"}]},
    "locations": {"entity": "location", "fields": []},
    "operators": {"entity": "employee", "fields": [{"key": "code", "label": "Employee code"}, {"key": "job", "label": "Work"}]},
}

CUSTOMER = {"key": "customer_id", "label": "Customer", "type": "ref", "table": "customers", "required": True}
SIZE = {"key": "size", "label": "Size"}
GSM = {"key": "gsm", "label": "GSM", "type": "whole"}
QUANTITY = {"key": "qty_kg", "label": "Quantity (kg)", "type": "number", "required": True}
PRODUCT = {"key": "product", "label": "Product", "required": True}
SHADE = {"key": "shade", "label": "Shade", "required": True}
DELIVERY = {"key": "delivery_date", "label": "Delivery date", "type": "date"}
PANTONE = {"key": "pantone_no", "label": "Pantone no."}
EMPLOYEE_CODE = {"table": "operators", "code": "code", "prefix": "EG", "first": 101}

KINDS = {
    "order": {"table": "sales_orders", "code": "order_no", "code_label": "Order no.", "prefix": "SO-", "first": 1001, "fixed_code": True,
              "date": "order_date", "due_days": 5, "unique": True, "fields": [
                  CUSTOMER, {"key": "order_name", "label": "Order name"}, PRODUCT, SIZE, GSM,
                  {"key": "shade_kind", "label": "Colour given as", "options": SHADE_KINDS, "default": "Shade"}, {"key": "shade", "label": "Shade"},
                  PANTONE, {"key": "customer_ref", "label": "Customer reference"}, QUANTITY,
                  {"key": "finish", "label": "Finishing", "options": FINISHES, "default": "Packing"},
                  {"key": "price_per_kg", "label": "Price per kg", "type": "number"}, {"key": "extra_per_kg", "label": "Extra charge per kg", "type": "number"},
                  {"key": "packing", "label": "Packing note"}, DELIVERY,
                  {"key": "status", "label": "Status", "options": ORDER_STATUS, "default": "Open"}]},
    "inward": {"table": "grey_inwards", "code": "grey_lot_no", "code_label": "Grey lot no.", "prefix": "G-", "first": 1, "fixed_code": True,
               "date": "inward_date", "unique": False, "fields": [
                   {"key": "party_dc_no", "label": "Party DC no.", "required": True}, CUSTOMER,
                   {"key": "supplier_id", "label": "Weaving / supplier", "type": "ref", "table": "suppliers"},
                   QUANTITY, {"key": "rolls", "label": "Rolls", "type": "whole", "required": True},
                   {"key": "location", "label": "Location"}, {"key": "vehicle_no", "label": "Vehicle no."}]},
    "lab": {"table": "lab_recipes", "code": "lab_code", "code_label": "Lab code", "prefix": "", "first": 1, "fixed_code": True,
            "date": "lab_date", "due_days": 3, "unique": True, "fields": [
                CUSTOMER, {"key": "order_id", "label": "Sales order", "type": "ref", "table": "sales_orders"}, SHADE,
                PANTONE, {"key": "buyer_ref", "label": "Buyer reference"},
                {"key": "fabric_type", "label": "Fabric type", "options": FABRIC_TYPES, "required": True},
                {"key": "dye_type", "label": "Dyes", "options": DYE_TYPES, "required": True}, {**DELIVERY, "label": "Needed by"}]},
    "recipe": {"table": "recipes", "code": "recipe_code", "code_label": "Recipe code", "prefix": "R-", "first": 101,
               "date": "recipe_date", "unique": True, "fields": [
                   CUSTOMER, SHADE, {"key": "lab_id", "label": "Lab code", "type": "ref", "table": "lab_recipes"},
                   {"key": "job_type", "label": "Type of work", "options": JOB_TYPES, "required": True}]},
}


def clean_field(conn: Connection, field: dict, raw):
    """Return one value ready to store, or refuse it with a message naming the field."""
    label, kind = field["label"], field.get("type")
    if kind == "bool":
        return bool(raw)
    text = str(raw if raw is not None else "").strip()
    if not text:
        if field.get("required"):
            raise HttpError(400, f"{label} is needed")
        return field.get("default")
    if kind == "number":
        value = number(text, label)
        if value <= 0:
            raise HttpError(400, f"{label} must be more than 0")
        return value
    if kind == "whole":
        return int(number(text, label, whole=True))
    if kind == "date":
        return iso_date(text, label)
    if kind == "ref":
        known = re.fullmatch(r"[0-9]{1,9}", text)
        found = scalar(conn, f"SELECT id FROM {field['table']} WHERE id = ?", (int(text),)) if known else None
        if not found:
            raise HttpError(400, f"{label}: pick one from the list")
        return found
    if kind == "gst":
        if not GST_NO.fullmatch(text.upper()):
            raise HttpError(400, f"{label} has 15 letters and digits, like 33ABCDE1234F1Z5")
        return text.upper()
    if field.get("options") and text not in field["options"]:
        raise HttpError(400, f"{label}: pick one of the choices")
    return text[:200]


def next_code(conn: Connection, spec: dict) -> str:
    """Return the number after the highest one used with this prefix."""
    pattern = re.compile(re.escape(spec["prefix"]) + r"([0-9]{1,9})")
    used = [int(m[1]) for (code,) in run(conn, f"SELECT {spec['code']} FROM {spec['table']}") if (m := pattern.fullmatch(code or ""))]
    return f"{spec['prefix']}{max(used, default=spec['first'] - 1) + 1}"


def as_list(value, label: str) -> list[dict]:
    """Return a list of objects from the request, or refuse anything else."""
    if not isinstance(value, list) or not all(isinstance(item, dict) for item in value):
        raise HttpError(400, f"{label} could not be read")
    return value


def chemical(conn: Connection, raw) -> dict:
    """Return the id and name of a chemical or dye from the list."""
    found = clean_field(conn, {"label": "Chemical or dye", "type": "ref", "table": "chemicals", "required": True}, raw)
    return {"chemical_id": found, "name": scalar(conn, "SELECT name FROM chemicals WHERE id = ?", (found,))}


def clean_options(conn: Connection, value) -> list[dict]:
    """Return lab dip options lettered A, B, C with their dyes and chemicals."""
    options = as_list(value or [], "Lab dip options")
    if len(options) > len(LETTERS):
        raise HttpError(400, f"Use at most {len(LETTERS)} options")
    out = []
    for letter, option in zip(LETTERS, options):
        percent = {"label": f"Dye % in option {letter}", "type": "number", "required": True}
        dyes = [{**chemical(conn, dye.get("chemical_id")), "percent": clean_field(conn, percent, dye.get("percent"))}
                for dye in as_list(option.get("dyes") or [], "Dyes")]
        if not dyes:
            raise HttpError(400, f"Add a dye to option {letter}")
        extra = {key: clean_field(conn, {"label": label, "type": "number"}, option.get(key)) for key, label in LAB_CHEMICALS.items()}
        out.append({"letter": letter, "dyes": dyes, **extra})
    return out


def clean_baths(conn: Connection, value) -> list[dict]:
    """Return a recipe's baths; one without chemicals must be a named step such as a hot wash."""
    baths = as_list(value or [], "Baths")
    if not baths:
        raise HttpError(400, "Add at least one bath")
    out = []
    for position, bath in enumerate(baths, 1):
        amount = {"label": f"Amount in bath {position}", "type": "number", "required": True}
        unit = {"label": "% or GPL", "options": UNITS, "required": True}
        lines = [{**chemical(conn, line.get("chemical_id")), "amount": clean_field(conn, amount, line.get("amount")),
                  "unit": clean_field(conn, unit, line.get("unit"))}
                 for line in as_list(bath.get("lines") or [], "Bath lines")]
        name = clean_field(conn, {"label": "Step name"}, bath.get("name"))
        if not lines and not name:
            raise HttpError(400, f"Bath {position} needs a chemical or dye, or a step name such as Hot wash")
        out.append({"name": name, "temp": clean_field(conn, {"label": "Temperature", "type": "number"}, bath.get("temp")),
                    "minutes": clean_field(conn, {"label": "Time (minutes)", "type": "number"}, bath.get("minutes")), "lines": lines})
    return out


def clean_items(conn: Connection, value) -> list[dict]:
    """Return the products inside one grey inward, each with its own size and GSM."""
    items = as_list(value or [], "Products")
    if not items:
        raise HttpError(400, "Tick at least one product")
    fields = [PRODUCT, SIZE, GSM, {"key": "kg", "label": "Kg", "type": "number"}]
    return [{f["key"]: clean_field(conn, f, item.get(f["key"])) for f in fields} for item in items]


EXTRA = {"lab": ("options", "Options", clean_options), "recipe": ("baths", "Baths", clean_baths), "inward": ("items", "Products", clean_items)}


def settle_order(data: dict) -> None:
    """Name the order's colour from the shade, Pantone code or customer reference, and drop charges that do not apply."""
    kind, needed = data["shade_kind"], {"Shade": "shade", "Pantone": "pantone_no", "Customer reference": "customer_ref"}
    if not data[needed[kind]]:
        raise HttpError(400, f"{kind if kind != 'Pantone' else 'Pantone no.'} is needed")
    data["shade"] = data["shade"] or (f"Pantone {data['pantone_no']}" if kind == "Pantone" else f"As per {data['customer_ref']}")
    data["pantone_no"] = data["pantone_no"] if kind == "Pantone" else None
    data["customer_ref"] = data["customer_ref"] if kind == "Customer reference" else None
    if data["finish"] == "Packing":
        data["extra_per_kg"] = None


def settle_lab(conn: Connection, data: dict) -> None:
    """Take a lab recipe's customer, shade, Pantone code and reference from its sales order, when it has one."""
    if not data["order_id"]:
        return
    order = get_record(conn, "order", data["order_id"])
    data.update(customer_id=order["customer_id"], shade=order["shade"], pantone_no=order["pantone_no"], buyer_ref=order["customer_ref"])


def settle_inward(data: dict, items: list[dict]) -> None:
    """Sum up the products of an inward for lists and lot cards."""
    weighed = sum(item["kg"] or 0 for item in items)
    if weighed > data["qty_kg"] + 0.001:
        raise HttpError(400, f"The products add up to {weighed:g} kg, more than the {data['qty_kg']:g} kg received")
    data["product"] = ", ".join(dict.fromkeys(item["product"] for item in items))
    data["size"], data["gsm"] = (items[0]["size"], items[0]["gsm"]) if len(items) == 1 else (None, None)


def get_record(conn: Connection, kind: str, record_id: int) -> dict:
    """Return one stored record or answer 404."""
    found = one(conn, f"SELECT * FROM {KINDS[kind]['table']} WHERE id = ?", (record_id,))
    if not found:
        raise HttpError(404, "Not found")
    return found


def shown(conn: Connection, field: dict, value):
    """Return a value as the audit trail shows it: names instead of ids."""
    if field.get("type") == "ref" and value:
        column = next((spec["code"] for spec in KINDS.values() if spec["table"] == field["table"]), "name")
        return scalar(conn, f"SELECT {column} FROM {field['table']} WHERE id = ?", (value,))
    if field.get("type") == "bool":
        return "Yes" if value else "No"
    return value


def refuse_locked(conn: Connection, kind: str, old: dict, data: dict) -> None:
    """Stop edits that would break an approved shade or grey already taken for batches."""
    if kind == "lab" and old["status"] == "Approved":
        raise HttpError(400, "The customer approved this shade. Change its status first, then edit it.")
    if kind == "inward":
        kg, rolls = grey_taken(conn, old["id"])
        if data["qty_kg"] < kg or data["rolls"] < rolls:
            raise HttpError(400, f"Batches already took {kg:g} kg and {rolls} rolls from this lot")
        if kg and data["customer_id"] != old["customer_id"]:
            raise HttpError(400, "Batches already use this grey, so its customer can't change")


def save_record(conn: Connection, kind: str, body: dict, person: dict, record_id: int | None = None) -> int:
    """Add a record, or change one when its id is given, and log what was entered or changed."""
    spec = KINDS[kind]
    code, day = spec["code"], spec["date"]
    old = get_record(conn, kind, record_id) if record_id else None
    data = {f["key"]: clean_field(conn, f, body.get(f["key"])) for f in spec["fields"]}
    if old:
        refuse_locked(conn, kind, old, data)
    typed = "" if spec.get("fixed_code") else str(body.get(code) or "").strip()[:40]
    data[code] = typed or (old[code] if old else next_code(conn, spec))
    data[day] = iso_date(body[day], "Date") if body.get(day) else (old[day] if old else ist_today().isoformat())
    if spec["unique"] and scalar(conn, f"SELECT COUNT(*) FROM {spec['table']} WHERE {code} = ? AND id != ?",
                                 (data[code], record_id or 0)):
        raise HttpError(400, f"{spec['code_label']} {data[code]} is already used")
    if not old and spec.get("due_days") and not data["delivery_date"]:
        data["delivery_date"] = (date.fromisoformat(data[day]) + timedelta(days=spec["due_days"])).isoformat()
    if kind == "order":
        settle_order(data)
    if kind == "lab":
        settle_lab(conn, data)
    if kind == "recipe":
        data["card"] = "Colour" if data["job_type"] in DYE_TYPES else "White"
    if kind in EXTRA:
        column, _, clean = EXTRA[kind]
        lines = clean(conn, body.get(column))
        data[column] = json.dumps(lines, ensure_ascii=False)
        if kind == "inward":
            settle_inward(data, lines)
    fields = [{"key": code, "label": spec["code_label"]}, {"key": day, "label": "Date"}, *spec["fields"]]
    if old:
        pairs = {f["label"]: (shown(conn, f, old[f["key"]]), shown(conn, f, data[f["key"]])) for f in fields}
        details = {label: {"from": before, "to": after} for label, (before, after) in pairs.items() if before != after}
        if kind in EXTRA and old[EXTRA[kind][0]] != data[EXTRA[kind][0]]:
            details[EXTRA[kind][1]] = "changed"
        if details:
            update_row(conn, spec["table"], record_id, data)
            record(conn, person, f"{kind}.change", kind, record_id, data[code], details, person["ip"])
        return record_id
    made = insert_row(conn, spec["table"], {**data, "created_by": person["id"], "created_at": datetime.now(timezone.utc)})
    record(conn, person, f"{kind}.create", kind, made, data[code],
           {f["label"]: shown(conn, f, data[f["key"]]) for f in fields[1:] if data[f["key"]]}, person["ip"])
    return made


def grey_taken(conn: Connection, inward_id: int) -> tuple[float, int]:
    """Return the kg and rolls batches took from a grey lot."""
    taken = one(conn, "SELECT COALESCE(SUM(grey_kg), 0) AS kg, COALESCE(SUM(rolls), 0) AS rolls FROM lots WHERE inward_id = ?",
                (inward_id,))
    return float(taken["kg"]), int(taken["rolls"])


LIST_SQL = {
    "order": (", (SELECT COALESCE(SUM(grey_kg), 0) FROM lots b WHERE b.order_id = r.id) AS planned_kg"
              ", (SELECT COALESCE(SUM(grey_kg), 0) FROM lots b WHERE b.order_id = r.id AND b.stage IS NULL) AS delivered_kg", ""),
    "inward": (", s.name AS supplier, (SELECT COALESCE(SUM(grey_kg), 0) FROM lots b WHERE b.inward_id = r.id) AS taken_kg"
               ", (SELECT COALESCE(SUM(rolls), 0) FROM lots b WHERE b.inward_id = r.id) AS taken_rolls",
               "LEFT JOIN suppliers s ON s.id = r.supplier_id"),
    "lab": (", o.order_no", "LEFT JOIN sales_orders o ON o.id = r.order_id"),
    "recipe": (", l.lab_code", "LEFT JOIN lab_recipes l ON l.id = r.lab_id"),
}


def list_records(conn: Connection, kind: str) -> list[dict]:
    """Return the latest 1,000 records with their names, balances and codes."""
    columns, joins = LIST_SQL[kind]
    found = rows(conn, f"SELECT r.*, c.name AS customer{columns} FROM {KINDS[kind]['table']} r "
                       f"JOIN customers c ON c.id = r.customer_id {joins} ORDER BY r.id DESC LIMIT 1000")
    for row in found:
        if kind == "inward":
            row["balance_kg"] = round(row["qty_kg"] - row["taken_kg"], 2)
            row["balance_rolls"] = row["rolls"] - row["taken_rolls"]
        if kind in EXTRA:
            row[EXTRA[kind][0]] = json.loads(row[EXTRA[kind][0]])
    return found


def set_lab_status(conn: Connection, lab_id: int, body: dict, person: dict) -> None:
    """Move a lab recipe on; approving needs the option the customer picked."""
    lab = get_record(conn, "lab", lab_id)
    status = clean_field(conn, {"label": "Status", "options": LAB_STATUS, "required": True}, body.get("status"))
    picked = None
    if status == "Approved":
        picked = str(body.get("picked") or "")
        if picked not in [option["letter"] for option in json.loads(lab["options"])]:
            raise HttpError(400, "Pick the option the customer chose")
    update_row(conn, "lab_recipes", lab_id, {"status": status, "picked": picked})
    record(conn, person, "lab.status", "lab", lab_id, lab["lab_code"],
           {"Status": {"from": lab["status"], "to": status}, "Option": picked}, person["ip"])


def set_lab_price(conn: Connection, lab_id: int, body: dict, person: dict) -> None:
    """Keep the approximate price per kg shared with the customer."""
    lab = get_record(conn, "lab", lab_id)
    price = clean_field(conn, {"label": "Price per kg", "type": "number", "required": True}, body.get("price_per_kg"))
    update_row(conn, "lab_recipes", lab_id, {"price_per_kg": price})
    record(conn, person, "lab.price", "lab", lab_id, lab["lab_code"],
           {"Price per kg": {"from": lab["price_per_kg"], "to": price}}, person["ip"])


def quantities(conn: Connection, recipe_id: int, kg, litres=None) -> dict:
    """Work out grams for a batch: % of the fabric weight, GPL times the litres in one bath (6 for each kg unless given)."""
    recipe = get_record(conn, "recipe", recipe_id)
    weight = clean_field(conn, {"label": "Weight (kg)", "type": "number", "required": True}, kg)
    water = clean_field(conn, {"label": "Water (litres)", "type": "number"}, litres) or weight * WATER_PER_KG
    baths = json.loads(recipe["baths"])
    for bath in baths:
        for line in bath["lines"]:
            base = weight * 10 if line["unit"] == "%" else water
            line["grams"] = round(line["amount"] * base, 1)
    return {"kg": weight, "litres": water, "total_litres": round(water * len(baths), 1), "baths": baths}


def list_names(conn: Connection, kind: str) -> list[dict]:
    """Return a list's entries by name."""
    extra = "".join(f", {f['key']}" for f in LISTS[kind]["fields"])
    return [{**row, "active": bool(row["active"])} for row in rows(conn, f"SELECT id, name{extra}, active FROM {kind} ORDER BY lower(name)")]


def save_name(conn: Connection, kind: str, body: dict, person: dict, entry_id: int | None = None) -> int:
    """Add an entry to a list, or rename it and switch it on or off."""
    name = " ".join(str(body.get("name") or "").split())[:200]
    if not name:
        raise HttpError(400, "Name is needed")
    old = one(conn, f"SELECT * FROM {kind} WHERE id = ?", (entry_id,)) if entry_id else None
    if entry_id and not old:
        raise HttpError(404, "Not found")
    if scalar(conn, f"SELECT COUNT(*) FROM {kind} WHERE lower(name) = lower(?) AND id != ?", (name, entry_id or 0)):
        raise HttpError(400, f"{name} is already in the list")
    data = {"name": name, **{f["key"]: clean_field(conn, f, body.get(f["key"], old[f["key"]] if old else None)) for f in LISTS[kind]["fields"]}}
    if kind == "operators":
        data["code"] = data["code"] or next_code(conn, EMPLOYEE_CODE)
        if scalar(conn, "SELECT COUNT(*) FROM operators WHERE lower(code) = lower(?) AND id != ?", (data["code"], entry_id or 0)):
            raise HttpError(400, f"Employee code {data['code']} is already used")
    if old:
        data["active"] = bool(body.get("active", old["active"]))
        update_row(conn, kind, entry_id, data)
        details = {key: {"from": old[key], "to": value} for key, value in data.items() if old[key] != value}
    else:
        entry_id = insert_row(conn, kind, data)
        details = {key: value for key, value in data.items() if key != "name" and value}
    record(conn, person, f"list.{'change' if old else 'add'}", LISTS[kind]["entity"], entry_id, name, details, person["ip"])
    return entry_id
