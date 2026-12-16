"""Client review of 16 Dec 2026: one supervisor team, checks inside cropping and packing, challans, shade checks and job types.

Revision ID: 0005
"""
import json

from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

PRODUCTS = ["Face towel", "Hand towel", "Bath towel", "Bath sheet", "Bath mat", "Bath robe", "Toweling"]
COLUMNS = {
    "customers": {"address": "TEXT", "gst_no": "TEXT", "contact": "TEXT", "phone": "TEXT"},
    "suppliers": {"kind": "TEXT", "address": "TEXT", "gst_no": "TEXT", "contact": "TEXT", "phone": "TEXT"},
    "operators": {"code": "TEXT"},
    "machines": {"unit": "TEXT NOT NULL DEFAULT 'Colour'"},
    "sales_orders": {"shade_kind": "TEXT NOT NULL DEFAULT 'Shade'", "pantone_no": "TEXT", "customer_ref": "TEXT",
                     "finish": "TEXT NOT NULL DEFAULT 'Packing'", "price_per_kg": "numeric(10, 2)", "extra_per_kg": "numeric(10, 2)"},
    "grey_inwards": {"items": "TEXT NOT NULL DEFAULT '[]'"},
    "recipes": {"job_type": "TEXT NOT NULL DEFAULT 'Reactive'"},
    "lots": {"job_type": "TEXT NOT NULL DEFAULT 'Reactive'", "finish": "TEXT NOT NULL DEFAULT 'Packing'", "dc_no": "TEXT"},
    "steps": {"job_no": "INTEGER"},
}
MOVED_TEAMS = {"finishing": "dyeing", "qc": "dispatch"}
RETIRED = ("qc", "dispatch")


def statements(lite: bool) -> list[str]:
    """Return the DDL and data moves for this database."""
    pk = "INTEGER PRIMARY KEY AUTOINCREMENT" if lite else "serial PRIMARY KEY"
    ts, flag = ("TEXT", "INTEGER") if lite else ("timestamptz", "boolean")
    now = "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))" if lite else "now()"
    yes, no = ("1", "0") if lite else ("true", "false")
    retired = ", ".join(f"'{key}'" for key in RETIRED)
    return [
        *(f"ALTER TABLE {table} ADD COLUMN {name} {kind}" for table, columns in COLUMNS.items() for name, kind in columns.items()),
        f"CREATE TABLE products (id {pk}, name TEXT NOT NULL, active {flag} NOT NULL DEFAULT {yes})",
        "CREATE UNIQUE INDEX products_name ON products (lower(name))",
        *(f"INSERT INTO products (name) VALUES ('{name}')" for name in PRODUCTS),
        f"""CREATE TABLE shade_checks (
            id {pk}, lot_id INTEGER NOT NULL REFERENCES lots(id) ON DELETE CASCADE,
            step_id INTEGER NOT NULL REFERENCES steps(id) ON DELETE CASCADE, at {ts} NOT NULL DEFAULT {now},
            person_id INTEGER REFERENCES people(id) ON DELETE SET NULL, matches {flag} NOT NULL,
            additions TEXT NOT NULL DEFAULT '[]', note TEXT NOT NULL DEFAULT '')""",
        "CREATE INDEX shade_checks_step ON shade_checks (step_id)",
        "UPDATE machines SET unit = 'White' WHERE lower(name) LIKE 'white%' OR lower(name) LIKE 'fong%'",
        "UPDATE sales_orders SET finish = 'Cropping' WHERE cropping",
        "UPDATE lots SET finish = 'Cropping' WHERE cropping",
        "ALTER TABLE sales_orders DROP COLUMN cropping",
        "UPDATE recipes SET job_type = 'White' WHERE card = 'White'",
        "UPDATE recipes SET job_type = 'Vat' WHERE card = 'Colour' AND lab_id IN (SELECT id FROM lab_recipes WHERE dye_type = 'Vat')",
        "UPDATE lots SET job_type = 'White' WHERE card = 'White'",
        "UPDATE lots SET job_type = (SELECT r.job_type FROM recipes r WHERE r.id = lots.recipe_id) WHERE recipe_id IS NOT NULL",
        "UPDATE steps SET job_no = (SELECT COUNT(*) FROM steps b WHERE b.stage = 'dyeing' AND b.id <= steps.id) WHERE stage = 'dyeing'",
        *(f"UPDATE people SET role = '{new}' WHERE role = '{old}'" for old, new in MOVED_TEAMS.items()),
        "UPDATE stages SET role = 'dyeing' WHERE role = 'finishing'",
        "UPDATE stages SET name = 'Cropping & shearing' WHERE key = 'cropping'",
        f"UPDATE stages SET active = {no}, position = position + 200 WHERE key IN ({retired})",
        "UPDATE stages SET position = 5 WHERE key = 'packing'",
        f"UPDATE steps SET stage = 'packing' WHERE stage IN ({retired}) AND finished_at IS NULL",
        f"UPDATE lots SET stage = 'packing' WHERE stage IN ({retired})",
    ]


def keep_old_details() -> None:
    """Turn each inward's product into its first line, and give delivered lots the DC no. typed at delivery."""
    conn = op.get_bind()
    mark = "?" if conn.dialect.name == "sqlite" else "%s"
    for row in conn.exec_driver_sql("SELECT id, product, size, gsm FROM grey_inwards").mappings().all():
        items = [{"product": row["product"], "size": row["size"], "gsm": row["gsm"], "kg": None}]
        conn.exec_driver_sql(f"UPDATE grey_inwards SET items = {mark} WHERE id = {mark}", (json.dumps(items, ensure_ascii=False), row["id"]))
    sent = conn.exec_driver_sql("SELECT lot_id, data FROM steps WHERE stage = 'dispatch' AND finished_at IS NOT NULL").mappings().all()
    for row in sent:
        data = json.loads(row["data"]) if isinstance(row["data"], str) else row["data"]
        if data.get("dc_no"):
            conn.exec_driver_sql(f"UPDATE lots SET dc_no = {mark} WHERE id = {mark}", (data["dc_no"], row["lot_id"]))


def upgrade() -> None:
    for statement in statements(op.get_bind().dialect.name == "sqlite"):
        op.execute(statement)
    keep_old_details()


def downgrade() -> None:
    raise NotImplementedError("Restore a backup to go back before the client review changes")
