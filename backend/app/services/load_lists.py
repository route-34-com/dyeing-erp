"""Loads customers, suppliers, chemicals, warehouses and employees from the client's own spreadsheet exports."""
from pathlib import Path

from sqlalchemy import Connection

from app.db.rows import insert_row, one, scalar, update_row

DYE_RANGES = ("EPSILON", "CORAVAT", "NOVATIC", "OBERON")
SAMPLE_ITEMS = {"milk", "sugar", "chocolate"}


def sheet(path: Path) -> list[dict]:
    """Return a spreadsheet's rows as dicts keyed by its first filled row."""
    import openpyxl

    book = openpyxl.load_workbook(path, data_only=True)
    filled = [row for row in book.worksheets[0].iter_rows(values_only=True) if sum(cell not in (None, "") for cell in row) > 1]
    book.close()
    return [dict(zip(filled[0], row)) for row in filled[1:]] if filled else []


def names(entries: list[dict], column: str) -> list[str]:
    """Return the filled names of a column with spaces tidied."""
    return [text for entry in entries if (text := " ".join(str(entry.get(column) or "").split()))]


def text(entry: dict, column: str) -> str | None:
    """Return one cell with spaces tidied, or None when it is empty."""
    return " ".join(str(entry.get(column) or "").split()) or None


def employees(entries: list[dict]) -> list[dict]:
    """Return the code, name and work of active employees, and nothing else from the employee file."""
    return [{"name": name, "code": text(entry, "ID"), "job": text(entry, "Designation")} for entry in entries
            if str(entry.get("Status")).strip() == "Active" and (name := text(entry, "First Name"))]


def addressed(entries: list[dict], name_column: str, address_columns: list[str], phone_column: str | None = None) -> list[dict]:
    """Return each name once with its address, and its phone when the file has one."""
    found: dict[str, dict] = {}
    for entry in entries:
        if not (name := text(entry, name_column)) or name.lower() in found:
            continue
        parts = [part.strip(" ,") for column in address_columns if (part := text(entry, column))]
        found[name.lower()] = {"name": name, "address": ", ".join(parts)[:200] or None, "phone": text(entry, phone_column) if phone_column else None}
    return list(found.values())


def suppliers(folder: Path) -> list[dict]:
    """Return suppliers from the supplier address list and the supplier list, each name once."""
    found = addressed(sheet(folder / "Supplier Master.xlsx"), "Link Name (Links)",
                      ["Address Line 1", "Address Line 2", "City", "State", "Postal Code"], "Phone")
    known = {entry["name"].lower() for entry in found}
    more = addressed(sheet(folder / "Supplier.xlsx"), "Supplier Name", []) if (folder / "Supplier.xlsx").exists() else []
    return [*found, *(entry for entry in more if entry["name"].lower() not in known)]


def load_folder(conn: Connection, folder: Path) -> dict:
    """Add names not listed yet and fill empty details of those that are; returns how many were added and which items were left out."""
    materials = [e for e in sheet(folder / "Item Master.xlsx") if e.get("Item Group") == "Raw Material"]
    items = names(materials, "Item Name")
    left_out = [n for n in items if n.lower() in SAMPLE_ITEMS or " dyed " in n.lower()]
    wanted = {"customers": addressed(sheet(folder / "F_ Customer.xlsx"), "Customer Name", ["Customer Primary Address"]),
              "suppliers": suppliers(folder),
              "chemicals": [{"name": n, "kind": "Dye" if n.upper().startswith(DYE_RANGES) else "Chemical"}
                            for n in items if n not in left_out],
              "locations": [{"name": n} for n in names(sheet(folder / "WAREHOUSE Master.xlsx"), "Warehouse Name")],
              "operators": employees(sheet(folder / "EMPLOYEE Master.xlsx"))}
    added = dict.fromkeys(wanted, 0)
    for table, entries in wanted.items():
        for entry in entries:
            old = one(conn, f"SELECT * FROM {table} WHERE lower(name) = lower(?)", (entry["name"],))
            if table == "operators" and entry["code"] and scalar(conn, "SELECT COUNT(*) FROM operators WHERE code = ?", (entry["code"],)):
                entry = {**entry, "code": None}
            if not old:
                insert_row(conn, table, entry)
                added[table] += 1
            elif missing := {key: value for key, value in entry.items() if value and not old[key]}:
                update_row(conn, table, old["id"], missing)
    return {"added": added, "left_out": left_out}
