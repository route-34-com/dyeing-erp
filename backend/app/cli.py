"""Commands: `migrate` (schema to latest), `seed` (example people + lots), `erase`, `mock` (rebuild data/mock.db), `load <folder>` (client lists)."""
import json
import sys
from pathlib import Path

from app.api.auth import DEMO_PASSWORD
from app.auth.passwords import hash_password
from app.core.config import get_settings
from app.core.database import get_engine, make_engine, write_transaction
from app.db.mock import mark_built
from app.demo_data import build, story
from app.db.migrate import migrate, prepare
from app.db.rows import run, scalar

def seed(engine=None) -> None:
    engine = engine or get_engine()
    migrate(engine)
    with write_transaction(engine) as conn:
        if scalar(conn, "SELECT COUNT(*) FROM people"):
            print("Already has data. Run `python -m app.cli erase` first.")
            return
        demo_hash = hash_password(DEMO_PASSWORD)
        count = build(conn, demo_hash)
        story(conn, demo_hash)
        backfill_audit(conn)
    print(f"Example staff and {count} lots added.")


def backfill_audit(conn) -> None:
    """Write the audit history the example lots would have produced."""
    from app.db.rows import rows

    from app.flow import FORMS

    labels = {f["key"]: f["label"] for fields in FORMS.values() for f in fields}
    entries = []
    for lot in rows(conn, "SELECT l.id, l.lot_no, l.party, l.colour, l.grey_kg, l.created_at, p.id AS pid, p.name "
                          "FROM lots l JOIN people p ON p.username = 'dyeing' ORDER BY l.id"):
        entries.append((lot["created_at"], lot["pid"], lot["name"], "lot.create", lot["id"], lot["lot_no"],
                        {"party": lot["party"], "colour": lot["colour"], "grey_kg": lot["grey_kg"]}))
    for st in rows(conn, "SELECT s.lot_id, l.lot_no, g.name AS stage, s.started_at, s.finished_at, s.result, s.data, s.note, "
                         "ps.id AS sid, ps.name AS sname, pf.id AS fid, pf.name AS fname FROM steps s "
                         "JOIN lots l ON l.id = s.lot_id JOIN stages g ON g.key = s.stage "
                         "LEFT JOIN people ps ON ps.id = s.started_by LEFT JOIN people pf ON pf.id = s.finished_by"):
        if st["started_at"] and st["sid"]:
            entries.append((st["started_at"], st["sid"], st["sname"], "lot.start", st["lot_id"], st["lot_no"], {"stage": st["stage"]}))
        if st["finished_at"] and st["fid"]:
            data = json.loads(st["data"]) if isinstance(st["data"], str) else (st["data"] or {})
            data = {labels.get(k, k): v for k, v in data.items()}
            if st["result"] == "moved":
                entries.append((st["finished_at"], st["fid"], st["fname"], "lot.move", st["lot_id"], st["lot_no"],
                                {"from": st["stage"], "reason": st["note"]}))
            else:
                action = "lot.fail_qc" if st["result"] == "fail" else "lot.done"
                entries.append((st["finished_at"], st["fid"], st["fname"], action, st["lot_id"], st["lot_no"],
                                {"stage": st["stage"], "entered": data}))
    entries.sort(key=lambda e: str(e[0]))
    for at, pid, name, action, lot_id, label, details in entries:
        run(conn, "INSERT INTO audit_log (at, person_id, person_name, action, entity, entity_id, label, details) "
                  "VALUES (?, ?, ?, ?, 'lot', ?, ?, ?)", (at, pid, name, action, lot_id, label, json.dumps(details)))


def upgrade() -> None:
    prepare(get_engine())
    print("Database is up to date.")


def mock() -> None:
    """Rebuild the committed example database from the seed data."""
    settings = get_settings()
    settings.mock_db.unlink(missing_ok=True)
    engine = make_engine(f"sqlite:///{settings.mock_db.as_posix()}")
    try:
        seed(engine)
    finally:
        engine.dispose()
    mark_built(settings.mock_db)
    print(f"Wrote {settings.mock_db}")


def load() -> None:
    """Add customers, suppliers, chemicals, warehouses and operators from the client's spreadsheet folder."""
    from app.services.load_lists import load_folder

    prepare(get_engine())
    with write_transaction() as conn:
        result = load_folder(conn, Path(sys.argv[2]))
    print("Added " + ", ".join(f"{count} {name}" for name, count in result["added"].items()))
    print("Left out: " + (", ".join(result["left_out"]) or "nothing"))


TABLES = ("shade_checks", "steps", "lots", "recipes", "lab_recipes", "grey_inwards", "sales_orders", "machines", "chemicals", "suppliers",
          "customers", "locations", "operators", "people")


def erase() -> None:
    with write_transaction() as conn:
        if conn.dialect.name == "sqlite":
            for table in TABLES:
                run(conn, f"DELETE FROM {table}")
            run(conn, f"DELETE FROM sqlite_sequence WHERE name IN ({', '.join(repr(t) for t in TABLES)})")
        else:
            run(conn, f"TRUNCATE {', '.join(TABLES)} RESTART IDENTITY CASCADE")
    print("All people, lists, orders and batches removed.")


if __name__ == "__main__":
    {"migrate": upgrade, "seed": seed, "erase": erase, "mock": mock, "load": load}[sys.argv[1]]()
