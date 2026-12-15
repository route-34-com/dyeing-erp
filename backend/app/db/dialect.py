"""SQL pieces that differ between Postgres and SQLite (the committed mock database)."""
from sqlalchemy import Connection

LITE_NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')"


class Sql:
    """Fragments for one connection's database."""

    def __init__(self, conn: Connection):
        self.lite = conn.dialect.name == "sqlite"

    @property
    def now(self) -> str:
        return LITE_NOW if self.lite else "now()"

    @property
    def today(self) -> str:
        """Moment today started in India."""
        return "strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+330 minutes', 'start of day', '-330 minutes')" if self.lite \
            else "(date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')"

    @property
    def days_ago(self) -> str:
        """Moment N days back, N given as the next ? parameter."""
        return "strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-' || ? || ' days')" if self.lite \
            else "now() - make_interval(days => ?::int)"

    @property
    def json_param(self) -> str:
        return "?" if self.lite else "?::jsonb"

    def hours(self, end: str, start: str) -> str:
        if self.lite:
            return f"((julianday({end}) - julianday({start})) * 24.0)"
        return f"(EXTRACT(EPOCH FROM ({end} - {start})) / 3600.0)"

    def round1(self, expr: str) -> str:
        return f"ROUND({expr}, 1)" if self.lite else f"ROUND(({expr})::numeric, 1)"

    def json_get(self, column: str, key: str) -> str:
        return f"json_extract({column}, '$.{key}')" if self.lite else f"{column}->>'{key}'"
