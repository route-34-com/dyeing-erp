"""Realistic example data for demos: named staff, knit buyers, three weeks of lots moving through the floor."""
import json
import random
from datetime import datetime, timedelta, timezone

from app.db.dialect import Sql
from app.db.rows import run, scalar

PEOPLE = [
    ("Karthik Raman", "manager", "manager"),
    ("Murugan K", "stores", "stores"), ("Selvi Rajan", "stores", "selvi"),
    ("Priya Shankar", "lab", "lab"), ("Deepa Venkat", "lab", "deepa"),
    ("Senthil Kumar", "dyeing", "dyeing"), ("Arun Prakash", "dyeing", "arun"), ("Manikandan S", "dyeing", "mani"),
    ("Ganesh Babu", "finishing", "finishing"), ("Ramesh Natarajan", "finishing", "ramesh"),
    ("Kavitha Mohan", "qc", "qc"), ("Lakshmi Narayanan", "qc", "lakshmi"),
    ("Vignesh R", "dispatch", "dispatch"), ("Suresh Pandian", "dispatch", "suresh"),
]
PARTIES = ["Sri Ganesh Knits", "Velan Textiles", "Kaveri Fabrics", "Annapoorna Garments", "Tiruppur Knit Craft",
           "Mahalakshmi Exports", "Sakthi Apparels", "Vetri Knitwear", "Own production"]
FABRICS = ["Single jersey 160 GSM", "Single jersey 180 GSM", "Interlock 220 GSM", "Pique 200 GSM", "Rib 1x1 240 GSM",
           "Fleece 280 GSM", "Lycra jersey 190 GSM", "Cotton poplin 60s", "Polyester-cotton 65/35"]
COLOURS = ["Navy", "Black", "White", "Maroon", "Bottle green", "Grey melange", "Sky blue", "Peach", "Teal", "Sand",
           "Ivory", "Red", "Pink", "Yellow", "Brown", "Blue", "Green"]
DYES = {"Navy": "Reactive navy 4.2%, salt 70 g/l", "Black": "Reactive black 6%, salt 80 g/l",
        "Maroon": "Reactive red 2.8% + blue 0.6%", "Bottle green": "Reactive green 3.5%, salt 65 g/l"}
STAGES = ["inward", "lab", "dyeing", "finishing", "qc", "dispatch"]
TEAM = {"inward": "stores", "lab": "lab", "dyeing": "dyeing", "finishing": "finishing", "qc": "qc", "dispatch": "dispatch"}
FAIL_REASONS = ["Shade lighter than approved lab dip", "Patchy dyeing on two rolls", "Shade off by 1.5 dE under D65",
                "Uneven shade between rolls"]
NOTES = ["Two rolls slightly wet", "Buyer approved shade on WhatsApp", "Urgent for shipment", "Short by one roll",
         "Rerun on softener", ""]


def stage_data(rng: random.Random, stage: str, kg: float, colour: str, n: int) -> dict:
    """What each team would have typed when pressing Done."""
    return {
        "inward": {"weighed_kg": str(round(kg - rng.uniform(0, 4), 1)), "rolls": str(max(4, round(kg / 22))),
                   "rack": f"R-{rng.randint(1, 12)}"},
        "lab": {"recipe_no": f"RC-{300 + n}", "shade": rng.choice(["Matched first time"] * 3 + ["Matched after correction"]),
                "dyes": DYES.get(colour, f"Reactive {colour.lower()} {rng.uniform(1, 4):.1f}%, salt 60 g/l")},
        "dyeing": {"machine": rng.choice(["Soft-flow 1", "Soft-flow 2", "Jet 1", "Jet 2", "Jigger 1"]),
                   "program": rng.choice(["60°C reactive", "80°C reactive", "Cold pad batch"])},
        "finishing": {"process": rng.choice(["Stenter", "Compactor", "Stenter + Compactor"]),
                      "finished_m": str(int(kg * rng.uniform(3.6, 4.4)))},
        "qc": {"result": "Pass"},
        "dispatch": {"dc_no": f"DC-{1800 + n}", "packed_kg": str(round(kg * rng.uniform(0.95, 0.985), 1)),
                     "vehicle": f"TN 39 {rng.choice(['AB', 'BK', 'CM', 'DX'])} {rng.randint(1000, 9999)}"},
    }[stage]


def build(conn, password_hash: str, history_lots: int = 58, active_lots: int = 18) -> int:
    """Insert staff and lots; returns the number of lots."""
    rng = random.Random(34)
    now = datetime.now(timezone.utc)
    q = Sql(conn)
    team: dict[str, list[int]] = {}
    for name, role, username in PEOPLE:
        pid = scalar(conn, "INSERT INTO people (name, role, username, email, password_hash, status, created_at) "
                           "VALUES (?, ?, ?, ?, ?, 'active', ?) RETURNING id",
                     (name, role, username, f"{username}@emsworth.demo", password_hash, now - timedelta(days=30)))
        team.setdefault(role, []).append(pid)
    targets = {k: float(v) for k, v in conn.exec_driver_sql("SELECT key, target_hours FROM stages")}
    starts = sorted([now - timedelta(hours=rng.uniform(60, 21 * 24)) for _ in range(history_lots)] +
                    [now - timedelta(hours=rng.uniform(0.5, 40)) for _ in range(active_lots)])
    for n, created in enumerate(starts, 1):
        kg = float(round(rng.uniform(150, 650) / 5) * 5)
        colour, party, fabric = rng.choice(COLOURS), rng.choice(PARTIES), rng.choice(FABRICS)
        lot_id = scalar(conn, "INSERT INTO lots (lot_no, party, fabric, colour, grey_kg, rolls, due_date, created_at) "
                              "VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
                        (f"L-{2400 + n}", party, fabric, colour, kg, max(4, round(kg / 22)),
                         (created + timedelta(days=rng.randint(4, 6))).date(), created))
        path, t, redyes, failed = list(STAGES), created, 0, False
        i = 0
        while i < len(path):
            stage = path[i]
            target = targets[stage]
            wait = rng.uniform(0.2, 1.4) if rng.random() > 0.1 else rng.uniform(2, 4)
            work = target * rng.uniform(0.45, 1.0)
            if rng.random() < 0.13:
                work = target * rng.uniform(1.25, 1.9)
            started, finished = t + timedelta(hours=wait), t + timedelta(hours=wait + work)
            worker = rng.choice(team[TEAM[stage]])
            if finished > now:
                begun = started < now
                run(conn, "INSERT INTO steps (lot_id, stage, entered_at, started_at, started_by) VALUES (?, ?, ?, ?, ?)",
                    (lot_id, stage, t, started if begun else None, worker if begun else None))
                run(conn, "UPDATE lots SET stage = ?, redyes = ? WHERE id = ?", (stage, redyes, lot_id))
                break
            fail = stage == "qc" and not failed and rng.random() < (0.09 if created < now - timedelta(hours=40) else 0.45)
            data = ({"result": "Fail", "reason": rng.choice(FAIL_REASONS)} if fail
                    else stage_data(rng, stage, kg, colour, n))
            note = rng.choice(NOTES) if rng.random() < 0.15 else ""
            run(conn, "INSERT INTO steps (lot_id, stage, entered_at, started_at, started_by, finished_at, finished_by, "
                      f"result, data, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, {q.json_param}, ?)",
                (lot_id, stage, t, started, worker, finished, worker,
                 "fail" if fail else ("pass" if stage == "qc" else "done"), json.dumps(data, ensure_ascii=False), note))
            t = finished
            if fail:
                failed, redyes = True, redyes + 1
                path[i + 1:i + 1] = ["dyeing", "finishing", "qc"]
            i += 1
        else:
            run(conn, "UPDATE lots SET stage = NULL, closed_at = ?, redyes = ? WHERE id = ?", (t, redyes, lot_id))
    return len(starts)


def story(conn, password_hash: str) -> None:
    """Extra moments so a demo touches every feature: invites, switched-off staff, manual moves, urgent lots, audit."""
    from app.db.rows import one, rows

    rng = random.Random(35)
    now = datetime.now(timezone.utc)
    ids = {u: pid for pid, u in conn.exec_driver_sql("SELECT id, username FROM people")}
    manager = ids["manager"]

    def audit(at, pid, name, action, entity=None, entity_id=None, label="", details=None, ip="192.168.1.20"):
        run(conn, "INSERT INTO audit_log (at, person_id, person_name, action, entity, entity_id, label, details, ip) "
                  "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (at, pid, name, action, entity, entity_id, label, json.dumps(details or {}, ensure_ascii=False), ip))

    balaji = scalar(conn, "INSERT INTO people (name, role, username, email, status, password_hash, created_at) "
                          "VALUES ('Balaji Subramaniam', 'dyeing', 'invited-balaji', 'balaji@emsworth.demo', 'invited', '!', ?) "
                          "RETURNING id", (now - timedelta(days=1, hours=3),))
    prakash = scalar(conn, "INSERT INTO people (name, role, username, email, status, password_hash, created_at) "
                           "VALUES ('Prakash M', 'finishing', 'prakash', 'prakash@emsworth.demo', 'disabled', ?, ?) "
                           "RETURNING id", (password_hash, now - timedelta(days=40)))
    audit(now - timedelta(days=1, hours=3), manager, "Karthik Raman", "user.invite", "person", balaji, "Balaji Subramaniam",
          {"email": "balaji@emsworth.demo", "team": "Dyeing", "emailed": True})
    audit(now - timedelta(hours=20), None, "", "user.invite_opened", "person", balaji, "Balaji Subramaniam",
          {"email": "balaji@emsworth.demo"}, "49.204.17.82")
    audit(now - timedelta(days=5, hours=2), manager, "Karthik Raman", "user.change", "person", prakash, "Prakash M",
          {"status": {"from": "active", "to": "disabled"}})
    audit(now - timedelta(days=9), manager, "Karthik Raman", "user.change", "person", ids["deepa"], "Deepa Venkat",
          {"role": {"from": "Quality check", "to": "Lab"}})
    audit(now - timedelta(days=6, hours=4), manager, "Karthik Raman", "stage.target", "stage", None, "Dyeing",
          {"target_hours": {"from": 9, "to": 10}})
    audit(now - timedelta(days=2, hours=5), manager, "Karthik Raman", "user.reset_link", "person", ids["qc"], "Kavitha Mohan",
          {"emailed": True})
    audit(now - timedelta(days=2, hours=4), ids["qc"], "Kavitha Mohan", "user.reset_done", "person", ids["qc"], "Kavitha Mohan",
          {}, "192.168.1.34")
    audit(now - timedelta(hours=26), ids["arun"], "Arun Prakash", "auth.login_failed", "person", ids["arun"], "arun",
          {"username": "arun"}, "192.168.1.41")
    audit(now - timedelta(hours=7), ids["stores"], "Murugan K", "access.denied", None, None, "/api/board",
          {"method": "GET", "path": "/api/board", "reason": "Your team doesn't have access to this"}, "192.168.1.12")
    for days in range(3, 0, -1):
        for name, username in [(n, u) for n, _, u in PEOPLE]:
            if rng.random() < 0.8:
                at = (now - timedelta(days=days)).replace(hour=2, minute=30) + timedelta(minutes=rng.randint(0, 90))
                audit(at, ids[username], name, "auth.login", "person", ids[username], name, {}, f"192.168.1.{rng.randint(10, 60)}")
    for pid, username in ids.items():
        run(conn, "UPDATE people SET last_login_at = ? WHERE id = ?", (now - timedelta(hours=rng.uniform(1, 30)), pid))

    for stage, reason in (("lab", "Buyer approved shade on call, skip to dyeing"), ("dispatch", "Packed early for urgent truck")):
        step = one(conn, "SELECT s.id, s.lot_id, l.lot_no FROM steps s JOIN lots l ON l.id = s.lot_id "
                         "WHERE s.stage = ? AND s.finished_at IS NOT NULL AND s.result = 'done' ORDER BY s.id DESC LIMIT 1", (stage,))
        if step:
            run(conn, "UPDATE steps SET result = 'moved', note = ?, finished_by = ?, data = '{}' WHERE id = ?",
                (reason, manager, step["id"]))
    for lot in rows(conn, "SELECT id FROM lots WHERE stage IS NOT NULL ORDER BY created_at LIMIT 3"):
        run(conn, "UPDATE lots SET due_date = ? WHERE id = ?", ((now - timedelta(days=rng.choice([0, 1]))).date(), lot["id"]))
