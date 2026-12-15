"""Loads customers, suppliers, chemicals, warehouses and machine operators from the client's own spreadsheet exports."""
from pathlib import Path

from sqlalchemy import Connection

from app.db.rows import insert_row, scalar

DYE_RANGES = ("EPSILON", "CORAVAT", "NOVATIC", "OBERON")
SAMPLE_ITEMS = {"milk", "sugar", "chocolate"}
FLOOR_WORK = {"COLOUR", "WHITE", "CROPPING", "PACKING"}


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


def floor_staff(entries: list[dict]) -> list[dict]:
    """Return the name and work of active floor staff, and nothing else from the employee file."""
    return [{"name": name, "job": " ".join(str(entry.get("Designation") or "").split()) or None} for entry in entries
            if str(entry.get("Status")).strip() == "Active" and str(entry.get("Department")).strip().upper() in FLOOR_WORK
            and (name := " ".join(str(entry.get("First Name") or "").split()))]


def suppliers(folder: Path) -> list[str]:
    """Return suppliers from the supplier list and the supplier address list, each name once."""
    found = names(sheet(folder / "Supplier.xlsx"), "Supplier Name") if (folder / "Supplier.xlsx").exists() else []
    found += names(sheet(folder / "Supplier Master.xlsx"), "Link Name (Links)")
    seen: set[str] = set()
    return [n for n in found if not (n.lower() in seen or seen.add(n.lower()))]


def load_folder(conn: Connection, folder: Path) -> dict:
    """Add every name not already listed; returns how many were added and which items were left out."""
    materials = [e for e in sheet(folder / "Item Master.xlsx") if e.get("Item Group") == "Raw Material"]
    items = names(materials, "Item Name")
    left_out = [n for n in items if n.lower() in SAMPLE_ITEMS or " dyed " in n.lower()]
    wanted = {"customers": [{"name": n} for n in names(sheet(folder / "F_ Customer.xlsx"), "Customer Name")],
              "suppliers": [{"name": n} for n in suppliers(folder)],
              "chemicals": [{"name": n, "kind": "Dye" if n.upper().startswith(DYE_RANGES) else "Chemical"}
                            for n in items if n not in left_out],
              "locations": [{"name": n} for n in names(sheet(folder / "WAREHOUSE Master.xlsx"), "Warehouse Name")],
              "operators": floor_staff(sheet(folder / "EMPLOYEE Master.xlsx"))}
    added = dict.fromkeys(wanted, 0)
    for table, entries in wanted.items():
        for entry in entries:
            if not scalar(conn, f"SELECT COUNT(*) FROM {table} WHERE lower(name) = lower(?)", (entry["name"],)):
                insert_row(conn, table, entry)
                added[table] += 1
    return {"added": added, "left_out": left_out}
