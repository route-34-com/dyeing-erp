"""Realistic example data for demos: named staff, towel buyers, three weeks of batches moving through the floor."""
import json
import random
from datetime import datetime, timedelta, timezone

from app.db.dialect import Sql
from app.db.rows import insert_row, run, scalar
from app.services.records import quantities

PEOPLE = [
    ("Karthik Raman", "manager", "manager"),
    ("Murugan K", "office", "office"), ("Selvi Rajan", "office", "selvi"),
    ("Priya Shankar", "lab", "lab"), ("Deepa Venkat", "lab", "deepa"),
    ("Senthil Kumar", "dyeing", "dyeing"), ("Arun Prakash", "dyeing", "arun"), ("Manikandan S", "dyeing", "mani"),
    ("Ganesh Babu", "finishing", "finishing"), ("Ramesh Natarajan", "finishing", "ramesh"),
    ("Velu Samy", "cropping", "cropping"),
    ("Kavitha Mohan", "qc", "qc"), ("Lakshmi Narayanan", "qc", "lakshmi"),
    ("Vignesh R", "dispatch", "dispatch"), ("Suresh Pandian", "dispatch", "suresh"),
]
PARTIES = ["Sri Ganesh Towels", "Velan Home Textiles", "Kaveri Terry", "Annapoorna Exports", "Amaravathi Linens",
           "Mahalakshmi Exports", "Sakthi Towels", "Vetri Home Furnishing"]
SUPPLIERS = ["Ponni Weaving Mills", "Arun Looms", "Cauvery Terry Weavers"]
FABRICS = [("Bath towel", "70 x 140", 450), ("Hand towel", "50 x 90", 450), ("Face towel", "30 x 30", 400),
           ("Bath sheet", "90 x 160", 500), ("Waffle towel", "70 x 140", 300), ("Pool towel", "80 x 160", 430)]
COLOURS = ["Navy", "Black", "White", "Maroon", "Bottle green", "Sky blue", "Peach", "Teal", "Sand", "Ivory", "Red", "Pink",
           "Grey", "Brown", "Blue", "Green"]
WHITES = {"White", "Ivory"}
MACHINES = [("Colour I", 250, 1500), ("Colour II", 450, 2700), ("Colour III", 650, 3900), ("White I", 750, 4500)]
CHEMICALS = ["Wetting oil", "Desizing enzyme", "Peroxide stabilizer", "Caustic soda", "Hydrogen peroxide", "Peroxide killer",
             "Acetic acid", "Levelling agent", "Glauber salt", "Soda ash", "Soaping agent", "Softener", "Optical brightener"]
DYES = ["Reactive Yellow", "Reactive Red", "Reactive Blue", "Reactive Black"]
SHADES = {
    "Navy": (0.35, 0.55, 2.4, 0), "Black": (0.5, 0.4, 0, 5.5), "Maroon": (1.1, 2.8, 0.35, 0), "Bottle green": (1.4, 0, 2.1, 0.4),
    "Sky blue": (0, 0.01, 0.35, 0), "Peach": (0.12, 0.15, 0, 0), "Teal": (0.55, 0, 1.3, 0), "Sand": (0.18, 0.08, 0.04, 0),
    "Red": (0.6, 3.2, 0, 0), "Pink": (0.03, 0.45, 0, 0), "Grey": (0.03, 0.04, 0, 0.45), "Brown": (1.6, 1.1, 0, 0.9),
    "Blue": (0, 0.15, 2.0, 0), "Green": (1.6, 0, 1.1, 0), "Coral": (0.45, 0.6, 0, 0), "Lilac": (0, 0.18, 0.22, 0),
    "Olive": (1.2, 0.3, 0.35, 0), "Rust": (1.8, 1.5, 0.15, 0)}
STAGES = ["dyeing", "hydro", "dryer", "cropping", "qc", "packing", "dispatch"]
TEAM = {"dyeing": "dyeing", "hydro": "finishing", "dryer": "finishing", "cropping": "cropping", "qc": "qc",
        "packing": "dispatch", "dispatch": "dispatch"}
LOCATIONS = ["Grey 1", "Grey 2", "White 1", "Colour 1"]
ORDER_NAMES = ["General", "Hotel white", "Export lot", "Spa range", "Repeat"]
OPERATORS = ["Raju", "Anand", "Muthu", "Dinesh"]
FAIL_REASONS = ["Shade lighter than approved lab dip", "Patchy dyeing on two rolls", "Shade off by 1.5 dE under D65",
                "Uneven shade between rolls"]
NOTES = ["Two rolls slightly wet", "Buyer approved shade on WhatsApp", "Urgent for shipment", "Short by one roll",
         "Rerun on softener", ""]


def stage_data(rng: random.Random, stage: str, kg: float, n: int) -> dict:
    """What each team would have typed when pressing Done."""
    operator = {"operator": rng.choice(OPERATORS)}
    return {
        "dyeing": {**operator, "loading_kg": str(kg)},
        "hydro": operator,
        "dryer": {**operator, "dry_kg": str(round(kg * rng.uniform(0.96, 0.99), 1))},
        "cropping": {"sides": rng.choice(["One side", "Both sides"]), **operator},
        "qc": {"result": "Pass"},
        "packing": {"packed_kg": str(round(kg * rng.uniform(0.94, 0.97), 1)), "pieces": str(int(kg / 0.45)),
                    "bundles": str(max(1, round(kg / 25)))},
        "dispatch": {"dc_no": f"DC-{1800 + n}", "vehicle": f"TN 39 {rng.choice(['AB', 'BK', 'CM', 'DX'])} {rng.randint(1000, 9999)}"},
    }[stage]


def lab_options(rng: random.Random, chemicals: dict[str, int], colour: str) -> list[dict]:
    """Three dips of one shade: lighter, middle and deeper, with salt and soda to suit the depth."""
    depth = sum(SHADES[colour])
    salt, soda = (20, 5) if depth < 1 else (40, 10) if depth < 3 else (60, 15)
    mix = [(name, percent * rng.uniform(0.95, 1.05)) for name, percent in zip(DYES, SHADES[colour]) if percent]
    return [{"letter": letter, "dyes": [{"chemical_id": chemicals[name], "name": name, "percent": round(percent * strength, 3)} for name, percent in mix],
             "salt_gpl": salt, "soda_gpl": soda, "caustic_pct": None, "hydrose_pct": None} for letter, strength in (("A", 0.92), ("B", 1), ("C", 1.08))]


def recipe_baths(ids: dict[str, int], option: dict | None) -> list[dict]:
    """The bath steps for a bleached white, or for the lab option the buyer picked."""
    white = option is None
    def line(name, amount, unit="%"):
        return {"chemical_id": ids[name], "name": name, "amount": amount, "unit": unit}

    def bath(name, temp, minutes, *lines):
        return {"name": name, "temp": temp, "minutes": minutes, "lines": list(lines)}

    bleach = [line("Wetting oil", 1), line("Caustic soda", 2), line("Hydrogen peroxide", 7 if white else 2), line("Peroxide stabilizer", 0.5)]
    if white:
        return [bath("RFD", 95, 60, *bleach, line("Optical brightener", 0.15)), bath("Hot wash", 85, 30), bath("Cold wash", None, 20),
                bath("Softening", 45, 30, line("Acetic acid", 0.3), line("Softener", 2))]
    dyes = [line(d["name"], d["percent"]) for d in option["dyes"]]
    return [bath("RFD", 85, 45, *bleach), bath("Neutralising", 50, 20, line("Peroxide killer", 0.5), line("Acetic acid", 0.5)),
            bath("Dyeing", 60, 60, line("Levelling agent", 1), *dyes, line("Glauber salt", option["salt_gpl"], "GPL"), line("Soda ash", option["soda_gpl"], "GPL")),
            bath("Soaping", 90, 20, line("Soaping agent", 0.5)), bath("Softening", 45, 30, line("Softener", 2))]


def add_lists(conn) -> dict[str, dict[str, int]]:
    """Insert the example customers, suppliers, chemicals and machines; returns their ids by name."""
    wanted = {"customers": [{"name": n} for n in PARTIES], "suppliers": [{"name": n} for n in SUPPLIERS],
              "chemicals": [{"name": n, "kind": "Chemical"} for n in CHEMICALS] + [{"name": n, "kind": "Dye"} for n in DYES],
              "locations": [{"name": n} for n in LOCATIONS], "operators": [{"name": n, "job": "Machine operator"} for n in OPERATORS],
              "machines": [{"name": n, "capacity_kg": kg, "litres": litres} for n, kg, litres in MACHINES]}
    return {table: {entry["name"]: insert_row(conn, table, entry) for entry in entries} for table, entries in wanted.items()}


def add_recipe(conn, rng: random.Random, ids: dict, party: str, colour: str, made: datetime, people: dict) -> int:
    """Insert a customer's recipe for a shade, with the approved lab dip behind it unless it is white."""
    white, lab_id, option = colour in WHITES, None, None
    count = scalar(conn, "SELECT COUNT(*) FROM recipes")
    who = {"customer_id": ids["customers"][party], "shade": colour}
    if not white:
        options = lab_options(rng, ids["chemicals"], colour)
        option = rng.choice(options)
        lab_id = insert_row(conn, "lab_recipes", {
            **who, "lab_code": str(8900 + count), "lab_date": (made - timedelta(days=6)).date(), "fabric_type": "Double pile",
            "dye_type": "Reactive", "status": "Approved", "picked": option["letter"], "price_per_kg": rng.choice([82, 88, 95, 110]),
            "options": json.dumps(options), "created_at": made - timedelta(days=6), "created_by": people["lab"][0]})
    return insert_row(conn, "recipes", {
        **who, "recipe_code": f"R-{101 + count}", "recipe_date": (made - timedelta(days=3)).date(), "lab_id": lab_id,
        "card": "White" if white else "Colour", "baths": json.dumps(recipe_baths(ids["chemicals"], option)),
        "created_at": made - timedelta(days=3), "created_by": people["manager"][0]})


def add_waiting_work(conn, rng: random.Random, ids: dict, people: dict) -> None:
    """Orders, grey and lab dips that have not reached the floor yet."""
    now, today = datetime.now(timezone.utc), datetime.now(timezone.utc).date()
    for n, (colour, status) in enumerate([("Coral", "Pending"), ("Lilac", "In progress"), ("Olive", "Sent to buyer"), ("Rust", "Rejected"), ("Navy", None), ("White", None)]):
        party, (product, size, gsm) = PARTIES[n], FABRICS[n]
        customer, qty = ids["customers"][party], rng.choice([400, 600, 900])
        order = insert_row(conn, "sales_orders", {
            "order_no": f"SO-{2001 + n}", "order_name": ORDER_NAMES[n % 5], "order_date": today, "customer_id": customer, "product": product, "size": size, "gsm": gsm,
            "shade": colour, "qty_kg": qty, "cropping": n % 2 == 0, "packing": "Bundles of 25", "delivery_date": today + timedelta(days=9 + n),
            "created_at": now, "created_by": people["office"][0]})
        insert_row(conn, "grey_inwards", {
            "party_dc_no": f"DC-{520 + n}", "inward_date": today, "customer_id": customer, "supplier_id": ids["suppliers"][SUPPLIERS[n % 3]],
            "product": f"Grey {product.lower()}", "grey_lot_no": f"G-{201 + n}", "size": size, "gsm": gsm, "qty_kg": qty, "rolls": qty // 25,
            "location": f"Grey {1 + n % 2}", "vehicle_no": f"TN 47 C {4100 + n}", "created_at": now, "created_by": people["office"][0]})
        if status:
            insert_row(conn, "lab_recipes", {
                "lab_code": str(9001 + n), "lab_date": today, "customer_id": customer, "order_id": order, "shade": colour,
                "fabric_type": "Single pile", "dye_type": "Reactive", "status": status, "delivery_date": today + timedelta(days=2),
                "options": json.dumps(lab_options(rng, ids["chemicals"], colour) if status != "Pending" else []),
                "created_at": now, "created_by": people["lab"][0]})
        else:
            add_recipe(conn, rng, ids, party, colour, now, people)


def build(conn, password_hash: str, history_lots: int = 58, active_lots: int = 18) -> int:
    """Insert staff and lots; returns the number of lots."""
    rng = random.Random(193)
    now = datetime.now(timezone.utc)
    q = Sql(conn)
    team: dict[str, list[int]] = {}
    for name, role, username in PEOPLE:
        pid = scalar(conn, "INSERT INTO people (name, role, username, email, password_hash, status, created_at) "
                           "VALUES (?, ?, ?, ?, ?, 'active', ?) RETURNING id",
                     (name, role, username, f"{username}@evergreen.demo", password_hash, now - timedelta(days=30)))
        team.setdefault(role, []).append(pid)
    targets = {k: float(v) for k, v in conn.exec_driver_sql("SELECT key, target_hours FROM stages")}
    ids, recipes = add_lists(conn), {}
    starts = sorted([now - timedelta(hours=rng.uniform(60, 21 * 24)) for _ in range(history_lots)] +
                    [now - timedelta(hours=rng.uniform(0.5, 40)) for _ in range(active_lots)])
    for n, created in enumerate(starts, 1):
        kg = float(round(rng.uniform(150, 650) / 5) * 5)
        colour, party, fabric = rng.choice(COLOURS), rng.choice(PARTIES), rng.choice(FABRICS)
        product, size, gsm = fabric
        cropping, rolls, qty = rng.random() < 0.6, max(4, round(kg / 22)), kg * rng.choice([1, 1, 2] if created > now - timedelta(hours=40) else [1])
        customer, due = ids["customers"][party], (created + timedelta(days=rng.randint(4, 6))).date()
        if (party, colour) not in recipes:
            recipes[party, colour] = add_recipe(conn, rng, ids, party, colour, created, team)
        order = insert_row(conn, "sales_orders", {
            "order_no": f"SO-{1000 + n}", "order_name": ORDER_NAMES[n % 5], "order_date": (created - timedelta(days=5)).date(), "customer_id": customer, "product": product,
            "size": size, "gsm": gsm, "shade": colour, "qty_kg": qty, "cropping": cropping, "packing": "Bundles of 25",
            "delivery_date": due, "status": "In production", "created_at": created - timedelta(days=5), "created_by": team["office"][0]})
        inward = insert_row(conn, "grey_inwards", {
            "party_dc_no": f"DC-{400 + n}", "inward_date": (created - timedelta(days=1)).date(), "customer_id": customer,
            "supplier_id": ids["suppliers"][rng.choice(SUPPLIERS)], "product": f"Grey {product.lower()}", "grey_lot_no": f"G-{100 + n}",
            "size": size, "gsm": gsm, "qty_kg": qty, "rolls": max(rolls, round(qty / 22)), "location": rng.choice(["Grey 1", "Grey 2"]),
            "vehicle_no": f"TN 47 B {1000 + n}", "created_at": created - timedelta(days=1), "created_by": team["office"][0]})
        name, _, litres = MACHINES[3] if colour in WHITES else next(m for m in MACHINES if m[1] >= kg)
        job = quantities(conn, recipes[party, colour], kg, litres)["baths"]
        lot_id = scalar(conn, "INSERT INTO lots (lot_no, party, fabric, colour, grey_kg, rolls, due_date, created_at, order_id, inward_id, "
                              "recipe_id, machine_id, litres, card, job, cropping) "
                              "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
                        (f"L-{2400 + n}", party, product, colour, kg, rolls, due, created, order, inward, recipes[party, colour],
                         ids["machines"][name], litres, "White" if colour in WHITES else "Colour", json.dumps(job), cropping))
        path, t, redyes, failed = [s for s in STAGES if s != "cropping" or cropping], created, 0, False
        i = 0
        while i < len(path):
            stage = path[i]
            target = targets[stage]
            wait = target * rng.uniform(0.03, 0.2)
            work = target * (rng.uniform(1.05, 1.5) if rng.random() < 0.13 else rng.uniform(0.45, 0.78))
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
                    else stage_data(rng, stage, kg, n))
            note = rng.choice(NOTES) if rng.random() < 0.15 else ""
            run(conn, "INSERT INTO steps (lot_id, stage, entered_at, started_at, started_by, finished_at, finished_by, "
                      f"result, data, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, {q.json_param}, ?)",
                (lot_id, stage, t, started, worker, finished, worker,
                 "fail" if fail else ("pass" if stage == "qc" else "done"), json.dumps(data, ensure_ascii=False), note))
            t = finished
            if fail:
                failed, redyes = True, redyes + 1
                path[i + 1:i + 1] = path[path.index("dyeing"):path.index("qc") + 1]
            i += 1
        else:
            run(conn, "UPDATE lots SET stage = NULL, closed_at = ?, redyes = ? WHERE id = ?", (t, redyes, lot_id))
            if qty <= kg / 0.95:
                run(conn, "UPDATE sales_orders SET status = 'Delivered' WHERE id = ?", (order,))
    add_waiting_work(conn, rng, ids, team)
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
                          "VALUES ('Balaji Subramaniam', 'dyeing', 'invited-balaji', 'balaji@evergreen.demo', 'invited', '!', ?) "
                          "RETURNING id", (now - timedelta(days=1, hours=3),))
    prakash = scalar(conn, "INSERT INTO people (name, role, username, email, status, password_hash, created_at) "
                           "VALUES ('Prakash M', 'finishing', 'prakash', 'prakash@evergreen.demo', 'disabled', ?, ?) "
                           "RETURNING id", (password_hash, now - timedelta(days=40)))
    audit(now - timedelta(days=1, hours=3), manager, "Karthik Raman", "user.invite", "person", balaji, "Balaji Subramaniam",
          {"email": "balaji@evergreen.demo", "team": "Dyeing", "emailed": True})
    audit(now - timedelta(hours=20), None, "", "user.invite_opened", "person", balaji, "Balaji Subramaniam",
          {"email": "balaji@evergreen.demo"}, "49.204.17.82")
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
    audit(now - timedelta(hours=7), ids["office"], "Murugan K", "access.denied", None, None, "/api/board",
          {"method": "GET", "path": "/api/board", "reason": "Your team doesn't have access to this"}, "192.168.1.12")
    for days in range(3, 0, -1):
        for name, username in [(n, u) for n, _, u in PEOPLE]:
            if rng.random() < 0.8:
                at = (now - timedelta(days=days)).replace(hour=2, minute=30) + timedelta(minutes=rng.randint(0, 90))
                audit(at, ids[username], name, "auth.login", "person", ids[username], name, {}, f"192.168.1.{rng.randint(10, 60)}")
    for pid, username in ids.items():
        run(conn, "UPDATE people SET last_login_at = ? WHERE id = ?", (now - timedelta(hours=rng.uniform(1, 30)), pid))

    for stage, reason in (("hydro", "Sent straight to dryer"), ("packing", "Packed early for urgent truck")):
        step = one(conn, "SELECT s.id, s.lot_id, l.lot_no FROM steps s JOIN lots l ON l.id = s.lot_id "
                         "WHERE s.stage = ? AND s.finished_at IS NOT NULL AND s.result = 'done' ORDER BY s.id DESC LIMIT 1", (stage,))
        if step:
            run(conn, "UPDATE steps SET result = 'moved', note = ?, finished_by = ?, data = '{}' WHERE id = ?",
                (reason, manager, step["id"]))
    for lot in rows(conn, "SELECT id FROM lots WHERE stage IS NOT NULL ORDER BY created_at LIMIT 3"):
        run(conn, "UPDATE lots SET due_date = ? WHERE id = ?", ((now - timedelta(days=rng.choice([0, 1]))).date(), lot["id"]))
