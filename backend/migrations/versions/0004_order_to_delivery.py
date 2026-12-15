"""Order-to-delivery flow: office and cropping teams, lists, orders, grey inward, lab, recipes, and batches through new stages.

Revision ID: 0004
"""
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

TEAMS_BEFORE = "'stores', 'lab'"
TEAMS_AFTER = "'office', 'cropping', 'lab'"
OTHER_TEAMS = "'dyeing', 'finishing', 'qc', 'dispatch', 'manager'"
LISTS = {"customers": "", "suppliers": "", "chemicals": "kind TEXT NOT NULL DEFAULT 'Chemical', ",
         "machines": "capacity_kg numeric(10, 2), litres numeric(10, 2), ", "locations": "", "operators": "job TEXT, "}
STAGES = [("dyeing", "Dyeing", "dyeing", 1, 10), ("hydro", "Hydro", "finishing", 2, 2),
          ("dryer", "Dryer", "finishing", 3, 4), ("cropping", "Cropping", "cropping", 4, 4),
          ("qc", "Checking", "qc", 5, 3), ("packing", "Packing", "dispatch", 6, 4), ("dispatch", "Delivery", "dispatch", 7, 6)]
RETIRED = {"inward": "dyeing", "lab": "dyeing", "finishing": "hydro"}


def statements(lite: bool) -> list[str]:
    """Return the DDL for this database."""
    pk = "INTEGER PRIMARY KEY AUTOINCREMENT" if lite else "serial PRIMARY KEY"
    ts, day = ("TEXT", "TEXT") if lite else ("timestamptz", "date")
    now = "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))" if lite else "now()"
    flag = "INTEGER" if lite else "boolean"
    yes, no = ("1", "0") if lite else ("true", "false")
    made = f"created_at {ts} NOT NULL DEFAULT {now}, created_by INTEGER REFERENCES people(id) ON DELETE SET NULL"
    return [
        *(f"CREATE TABLE {name} (id {pk}, name TEXT NOT NULL, {extra}active {flag} NOT NULL DEFAULT {yes})"
          for name, extra in LISTS.items()),
        *(f"CREATE UNIQUE INDEX {name}_name ON {name} (lower(name))" for name in LISTS),
        f"""CREATE TABLE sales_orders (
            id {pk}, order_no TEXT NOT NULL UNIQUE, order_date {day} NOT NULL, order_name TEXT,
            customer_id INTEGER NOT NULL REFERENCES customers(id), product TEXT NOT NULL, size TEXT, gsm INTEGER,
            shade TEXT NOT NULL, qty_kg numeric(10, 2) NOT NULL, cropping {flag} NOT NULL DEFAULT {no}, packing TEXT,
            delivery_date {day}, status TEXT NOT NULL DEFAULT 'Open', {made})""",
        f"""CREATE TABLE grey_inwards (
            id {pk}, party_dc_no TEXT NOT NULL, inward_date {day} NOT NULL,
            customer_id INTEGER NOT NULL REFERENCES customers(id), supplier_id INTEGER REFERENCES suppliers(id),
            product TEXT NOT NULL, grey_lot_no TEXT NOT NULL, size TEXT, gsm INTEGER, qty_kg numeric(10, 2) NOT NULL,
            rolls INTEGER NOT NULL, location TEXT, vehicle_no TEXT, {made})""",
        f"""CREATE TABLE lab_recipes (
            id {pk}, lab_code TEXT NOT NULL UNIQUE, lab_date {day} NOT NULL,
            customer_id INTEGER NOT NULL REFERENCES customers(id), order_id INTEGER REFERENCES sales_orders(id),
            shade TEXT NOT NULL, pantone_no TEXT, buyer_ref TEXT, fabric_type TEXT NOT NULL, dye_type TEXT NOT NULL,
            delivery_date {day}, status TEXT NOT NULL DEFAULT 'Pending', picked TEXT, price_per_kg numeric(10, 2),
            options TEXT NOT NULL DEFAULT '[]', {made})""",
        f"""CREATE TABLE recipes (
            id {pk}, recipe_code TEXT NOT NULL UNIQUE, recipe_date {day} NOT NULL,
            customer_id INTEGER NOT NULL REFERENCES customers(id), shade TEXT NOT NULL,
            lab_id INTEGER REFERENCES lab_recipes(id), card TEXT NOT NULL, baths TEXT NOT NULL, {made})""",
        "ALTER TABLE lots ADD COLUMN order_id INTEGER REFERENCES sales_orders(id)",
        "ALTER TABLE lots ADD COLUMN inward_id INTEGER REFERENCES grey_inwards(id)",
        "ALTER TABLE lots ADD COLUMN recipe_id INTEGER REFERENCES recipes(id)",
        "ALTER TABLE lots ADD COLUMN machine_id INTEGER REFERENCES machines(id)",
        "ALTER TABLE lots ADD COLUMN litres numeric(10, 2)",
        "ALTER TABLE lots ADD COLUMN roll_list TEXT",
        "ALTER TABLE lots ADD COLUMN card TEXT",
        "ALTER TABLE lots ADD COLUMN job TEXT NOT NULL DEFAULT '[]'",
        f"ALTER TABLE lots ADD COLUMN cropping {flag} NOT NULL DEFAULT {yes}",
        f"ALTER TABLE stages ADD COLUMN active {flag} NOT NULL DEFAULT {yes}",
        "UPDATE stages SET position = position + 100",
        *(f"UPDATE stages SET active = {no} WHERE key = '{key}'" for key in RETIRED),
        *(f"INSERT INTO stages (key, name, role, position, target_hours) VALUES ('{key}', '{name}', '{role}', {position}, {hours}) "
          f"ON CONFLICT (key) DO UPDATE SET name = excluded.name, role = excluded.role, position = excluded.position"
          for key, name, role, position, hours in STAGES),
        *(f"UPDATE steps SET stage = '{new}' WHERE stage = '{old}' AND finished_at IS NULL" for old, new in RETIRED.items()),
        *(f"UPDATE lots SET stage = '{new}' WHERE stage = '{old}'" for old, new in RETIRED.items()),
    ]


def change_teams(before: str, after: str) -> None:
    """Change which teams people may have; SQLite keeps that check in the stored table text."""
    conn = op.get_bind()
    if conn.dialect.name == "sqlite":
        version = conn.exec_driver_sql("PRAGMA schema_version").scalar()
        conn.exec_driver_sql("PRAGMA writable_schema = ON")
        conn.exec_driver_sql("UPDATE sqlite_master SET sql = replace(sql, ?, ?) WHERE type = 'table' AND name = 'people'",
                             (before, after))
        conn.exec_driver_sql(f"PRAGMA schema_version = {version + 1}")
        conn.exec_driver_sql("PRAGMA writable_schema = OFF")
        op.execute("UPDATE people SET role = 'office' WHERE role = 'stores'")
        return
    op.execute("ALTER TABLE people DROP CONSTRAINT people_role_check")
    op.execute("UPDATE people SET role = 'office' WHERE role = 'stores'")
    op.execute(f"ALTER TABLE people ADD CONSTRAINT people_role_check CHECK (role IN ({after}, {OTHER_TEAMS}))")


def upgrade() -> None:
    change_teams(TEAMS_BEFORE, TEAMS_AFTER)
    for statement in statements(op.get_bind().dialect.name == "sqlite"):
        op.execute(statement)


def downgrade() -> None:
    raise NotImplementedError("Restore a backup to go back before the order-to-delivery flow")
