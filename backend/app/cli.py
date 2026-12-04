"""Commands: `migrate` (schema to latest), `seed` (example people + lots), `erase`, and `mock` (rebuild data/mock.db)."""
import json
import sys
from datetime import datetime, timedelta, timezone

from app.api.auth import DEMO_PASSWORD
from app.auth.passwords import hash_password
from app.core.config import get_settings
from app.core.database import get_engine, make_engine, write_transaction
from app.db.mock import mark_built
from app.db.dialect import Sql
from app.db.migrate import migrate, prepare
from app.db.rows import run, scalar

# One account per role for now (real names come later).
PEOPLE = [("Stores", "stores"), ("Lab", "lab"), ("Dyeing", "dyeing"), ("Finishing", "finishing"),
          ("Quality check", "qc"), ("Dispatch", "dispatch"), ("Manager", "manager")]
WHO = {"inward": "Stores", "lab": "Lab", "dyeing": "Dyeing", "finishing": "Finishing", "qc": "Quality check",
       "dispatch": "Dispatch"}
DATA = {
    "inward": lambda kg: {"weighed_kg": str(kg - 2), "rolls": "12", "rack": "R-3"},
    "lab": lambda kg: {"recipe_no": "RC-214", "shade": "Matched first time", "dyes": "Reactive blue 3.2%, salt 60 g/l"},
    "dyeing": lambda kg: {"machine": "Soft-flow 1", "program": "60°C reactive"},
    "finishing": lambda kg: {"process": "Stenter + Compactor", "finished_m": str(int(kg * 4.1))},
    "qc": lambda kg: {"result": "Pass"},
    "dispatch": lambda kg: {"dc_no": "DC-881", "packed_kg": str(kg - 6), "vehicle": "TN 34 AB 1123"},
}
ORDER = ["inward", "lab", "dyeing", "finishing", "qc", "dispatch"]

# lot no, party, fabric, colour, kg, how far it got, hours ago it came in, and per-stage (wait, work) hours.
# "slow" stretches a stage past its target so the manager sees late flags.
LOTS = [
    ("L-1001", "Velan Textiles", "Cotton poplin 60s", "Navy", 420, "done", 70, {}),
    ("L-1002", "Kaveri Fabrics", "Cotton terry 450 GSM", "Ivory", 380, "done", 60, {"dyeing": (1, 14)}),
    ("L-1003", "Sri Ganesh Knits", "Single jersey 160 GSM", "Maroon", 260, "redye", 50, {}),
    ("L-1004", "Own production", "Cotton terry 500 GSM", "Teal", 510, "dispatch", 24, {}),
    ("L-1005", "Velan Textiles", "Cotton twill", "Black", 300, "qc", 26, {"lab": (2, 7)}),
    ("L-1006", "Kaveri Fabrics", "Cotton poplin 60s", "Sky blue", 240, "finishing", 20, {}),
    ("L-1007", "Own production", "Cotton terry 450 GSM", "Sand", 460, "dyeing", 13, {}),
    ("L-1008", "Sri Ganesh Knits", "Single jersey 160 GSM", "Bottle green", 200, "dyeing*", 9, {}),
    ("L-1009", "Velan Textiles", "Cotton twill", "Peach", 350, "lab", 12, {}),
    ("L-1010", "Kaveri Fabrics", "Polyester-cotton 65/35", "Grey melange", 280, "lab*", 3, {}),
    ("L-1011", "Own production", "Cotton terry 600 GSM", "White", 520, "inward", 1, {}),
    ("L-1012", "Sri Ganesh Knits", "Single jersey 180 GSM", "Navy", 230, "inward", 5, {}),
]
NORMAL = {"inward": (0.5, 1), "lab": (1, 3.5), "dyeing": (1.5, 7), "finishing": (1, 4), "qc": (0.5, 1.5),
          "dispatch": (0.5, 2)}


def seed(engine=None) -> None:
    engine = engine or get_engine()
    migrate(engine)
    with write_transaction(engine) as conn:
        if scalar(conn, "SELECT COUNT(*) FROM people"):
            print("Already has data. Run `python -m app.cli erase` first.")
            return
        ids = {}
        demo_hash = hash_password(DEMO_PASSWORD)
        for name, role in PEOPLE:
            ids[name] = scalar(conn, "INSERT INTO people (name, role, username, email, password_hash, status) "
                                     "VALUES (?, ?, ?, ?, ?, 'active') RETURNING id",
                               (name, role, role, f"{role}@demo.local", demo_hash))
        now = datetime.now(timezone.utc)
        for lot_no, party, fabric, colour, kg, upto, ago, slow in LOTS:
            t = now - timedelta(hours=ago)
            lot_id = scalar(conn, "INSERT INTO lots (lot_no, party, fabric, colour, grey_kg, rolls, due_date, created_at) "
                                  "VALUES (?, ?, ?, ?, ?, 12, ?, ?) RETURNING id",
                            (lot_no, party, fabric, colour, kg, (t + timedelta(days=3)).date(), t))
            redye = upto == "redye"
            started_open = upto.endswith("*")
            stop = upto.rstrip("*")
            path = ORDER if stop in ("done", "redye") else ORDER[:ORDER.index(stop) + 1]
            if redye:  # dyed, failed QC, back in dyeing now
                path = ["inward", "lab", "dyeing", "finishing", "qc", "dyeing"]
            for i, stage in enumerate(path):
                last = i == len(path) - 1 and stop != "done"
                wait, work = slow.get(stage, NORMAL[stage])
                entered = t
                started = entered + timedelta(hours=wait)
                finished = started + timedelta(hours=work)
                person = ids[WHO[stage]]
                if last:
                    begun = started_open or redye or stop in ("qc", "finishing")
                    run(conn, "INSERT INTO steps (lot_id, stage, entered_at, started_at, started_by) VALUES (?, ?, ?, ?, ?)",
                        (lot_id, stage, entered, started if begun and started < now else None, person if begun else None))
                    run(conn, "UPDATE lots SET stage = ? WHERE id = ?", (stage, lot_id))
                    break
                fail = redye and stage == "qc"
                data = {"result": "Fail", "reason": "Shade lighter than approved lab dip"} if fail else DATA[stage](kg)
                run(conn, "INSERT INTO steps (lot_id, stage, entered_at, started_at, started_by, finished_at, finished_by, "
                          f"result, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, {Sql(conn).json_param})",
                    (lot_id, stage, entered, started, person, finished, person,
                     "fail" if fail else ("pass" if stage == "qc" else "done"), json.dumps(data)))
                t = finished
            if redye:
                run(conn, "UPDATE lots SET redyes = 1 WHERE id = ?", (lot_id,))
            if stop == "done":
                run(conn, "UPDATE lots SET stage = NULL, closed_at = ? WHERE id = ?", (t, lot_id))
        backfill_audit(conn)
    print("Example people and 12 lots added.")


def backfill_audit(conn) -> None:
    """Write the audit history the example lots would have produced."""
    from app.db.rows import rows

    entries = []
    for lot in rows(conn, "SELECT l.id, l.lot_no, l.party, l.colour, l.grey_kg, l.created_at, p.id AS pid, p.name "
                          "FROM lots l JOIN people p ON p.role = 'stores' ORDER BY l.id"):
        entries.append((lot["created_at"], lot["pid"], lot["name"], "lot.create", lot["id"], lot["lot_no"],
                        {"party": lot["party"], "colour": lot["colour"], "grey_kg": lot["grey_kg"]}))
    for st in rows(conn, "SELECT s.lot_id, l.lot_no, g.name AS stage, s.started_at, s.finished_at, s.result, s.data, "
                         "ps.id AS sid, ps.name AS sname, pf.id AS fid, pf.name AS fname FROM steps s "
                         "JOIN lots l ON l.id = s.lot_id JOIN stages g ON g.key = s.stage "
                         "LEFT JOIN people ps ON ps.id = s.started_by LEFT JOIN people pf ON pf.id = s.finished_by"):
        if st["started_at"] and st["sid"]:
            entries.append((st["started_at"], st["sid"], st["sname"], "lot.start", st["lot_id"], st["lot_no"], {"stage": st["stage"]}))
        if st["finished_at"] and st["fid"]:
            data = json.loads(st["data"]) if isinstance(st["data"], str) else (st["data"] or {})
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


def erase() -> None:
    with write_transaction() as conn:
        if conn.dialect.name == "sqlite":
            for table in ("steps", "lots", "people"):
                run(conn, f"DELETE FROM {table}")
            run(conn, "DELETE FROM sqlite_sequence WHERE name IN ('steps', 'lots', 'people')")
        else:
            run(conn, "TRUNCATE steps, lots, people RESTART IDENTITY CASCADE")
    print("All people and lots removed.")


if __name__ == "__main__":
    {"migrate": upgrade, "seed": seed, "erase": erase, "mock": mock}[sys.argv[1]]()
