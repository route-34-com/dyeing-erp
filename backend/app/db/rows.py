from collections.abc import Mapping, Sequence
from datetime import date, datetime, timezone
from decimal import Decimal
from functools import lru_cache
from typing import Any

from sqlalchemy import Connection, CursorResult

from app.core.errors import HttpError

Params = Sequence[Any]


@lru_cache(maxsize=1024)
def driver_sql(sql: str) -> str:
    """Turn ? placeholders outside quoted text into %s and escape literal % signs for psycopg."""
    out, quoted = [], False
    for ch in sql:
        if ch == "'":
            quoted = not quoted
            out.append(ch)
        elif ch == "%":
            out.append("%%")
        elif ch == "?" and not quoted:
            out.append("%s")
        else:
            out.append(ch)
    return "".join(out)


def plain(value):
    """Return JSON-friendly values: Decimals as int or float, dates as YYYY-MM-DD."""
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, datetime):
        return value.isoformat(timespec="seconds")
    if isinstance(value, date):
        return value.isoformat()
    return value


def stamp(value: datetime) -> str:
    """Write a moment the way SQLite keeps it: UTC ISO text that sorts and compares as time."""
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + f"{value.microsecond // 1000:03d}Z"


def lite_param(value):
    """Turn Python dates into the text SQLite stores."""
    if isinstance(value, datetime):
        return stamp(value)
    if isinstance(value, date):
        return value.isoformat()
    return value


def run(conn: Connection, sql: str, params: Params = ()) -> CursorResult:
    """Run one statement written with ? placeholders."""
    if conn.dialect.name == "sqlite":
        return conn.exec_driver_sql(sql, tuple(lite_param(v) for v in params))
    return conn.exec_driver_sql(driver_sql(sql), tuple(params))


def rows(conn: Connection, sql: str, params: Params = ()) -> list[dict]:
    """Return every row of a query as dicts."""
    return [{k: plain(v) for k, v in r.items()} for r in run(conn, sql, params).mappings()]


def one(conn: Connection, sql: str, params: Params = ()) -> dict | None:
    """Return the first row of a query, or None."""
    row = run(conn, sql, params).mappings().first()
    return {k: plain(v) for k, v in row.items()} if row else None


def scalar(conn: Connection, sql: str, params: Params = ()):
    """Return the first column of the first row."""
    return plain(run(conn, sql, params).scalar())


def execute(conn: Connection, sql: str, params: Params = ()) -> int:
    """Run a statement and return the number of changed rows."""
    return run(conn, sql, params).rowcount


def marks(values: Sequence[Any] | Mapping[str, Any]) -> str:
    """Return one ? placeholder per value, comma separated."""
    return ", ".join("?" for _ in values)


def insert_row(conn: Connection, table: str, data: Mapping[str, Any]) -> int:
    """Insert a row and return its id."""
    return scalar(conn, f"INSERT INTO {table} ({', '.join(data)}) VALUES ({marks(data)}) RETURNING id",
                  tuple(data.values()))


def insert_rows(conn: Connection, table: str, data: Sequence[Mapping[str, Any]]) -> None:
    """Insert rows with the same columns in one statement."""
    if not data:
        return
    values = ", ".join(f"({marks(row)})" for row in data)
    run(conn, f"INSERT INTO {table} ({', '.join(data[0])}) VALUES {values}", [v for row in data for v in row.values()])


def update_row(conn: Connection, table: str, row_id: int, data: Mapping[str, Any]) -> None:
    """Update a row by id, answering 404 when it does not exist."""
    assignments = ", ".join(f"{column} = ?" for column in data)
    if not execute(conn, f"UPDATE {table} SET {assignments} WHERE id = ?", (*data.values(), row_id)):
        raise HttpError(404, "Not found")


def date_filter(query: Mapping[str, Any], column: str) -> tuple[list[str], list[Any]]:
    """Build from/to conditions on a date column."""
    where, params = [], []
    if query.get("from"):
        where.append(f"{column} >= ?")
        params.append(query["from"])
    if query.get("to"):
        where.append(f"{column} <= ?")
        params.append(query["to"])
    return where, params


def where_sql(where: list[str]) -> str:
    """Join conditions into a WHERE clause."""
    return "WHERE " + " AND ".join(where) if where else ""


def setting_value(conn: Connection, key: str) -> str | None:
    """Read one value from the settings table."""
    return scalar(conn, "SELECT value FROM settings WHERE key = ?", (key,))


def set_setting(conn: Connection, key: str, value: str) -> None:
    """Write one value to the settings table."""
    execute(conn, "INSERT INTO settings (key, value) VALUES (?, ?) "
                  "ON CONFLICT (key) DO UPDATE SET value = excluded.value", (key, value))
