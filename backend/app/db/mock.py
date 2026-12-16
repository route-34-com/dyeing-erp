"""The committed example database: copied to a working file on first use, with its times moved up to now."""
import shutil
import sqlite3
import time
from contextlib import closing
from pathlib import Path

STAMPS = {"lots": ["created_at", "closed_at"], "steps": ["entered_at", "started_at", "finished_at"], "shade_checks": ["at"],
          "audit_log": ["at"], "people": ["created_at", "last_login_at"],
          "sales_orders": ["created_at"], "grey_inwards": ["created_at"], "lab_recipes": ["created_at"], "recipes": ["created_at"]}
DAYS = {"lots": ["due_date"], "sales_orders": ["order_date", "delivery_date"], "grey_inwards": ["inward_date"],
        "lab_recipes": ["lab_date", "delivery_date"], "recipes": ["recipe_date"]}


def mark_built(path: Path) -> None:
    """Remember when the example data was made (unix minutes, kept in SQLite's user_version)."""
    with closing(sqlite3.connect(path)) as db:
        db.execute(f"PRAGMA user_version = {int(time.time() // 60)}")


def ensure_working_copy(mock: Path, working: Path) -> None:
    """Create the working database from the example one, shifting every time so the lots look current."""
    if working.exists() or not mock.exists():
        return
    working.parent.mkdir(parents=True, exist_ok=True)
    temp = working.with_suffix(".tmp")
    shutil.copyfile(mock, temp)
    with closing(sqlite3.connect(temp)) as db, db:
        built = db.execute("PRAGMA user_version").fetchone()[0]
        if built:
            seconds = int(time.time()) - built * 60
            for table, columns in STAMPS.items():
                for column in columns:
                    db.execute(f"UPDATE {table} SET {column} = strftime('%Y-%m-%dT%H:%M:%fZ', {column}, ?) "
                               f"WHERE {column} IS NOT NULL", (f"{seconds:+d} seconds",))
            for table, columns in DAYS.items():
                for column in columns:
                    db.execute(f"UPDATE {table} SET {column} = date({column}, ?) WHERE {column} IS NOT NULL",
                               (f"{seconds // 86400:+d} days",))
            db.execute("PRAGMA user_version = 0")
    temp.replace(working)
