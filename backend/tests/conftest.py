"""Fresh database per test (SQLite file by default, a throwaway Postgres schema when DATABASE_URL is Postgres)."""
import os
import tempfile
from pathlib import Path

os.environ["DB_SCHEMA"] = "dye_test"
os.environ["AUTH_REQUIRED"] = "true"
for key in ("SMTP_HOST", "SMTP_FROM", "SMTP_USER", "SMTP_PASSWORD", "APP_URL", "ADMIN_EMAIL", "ADMIN_PASSWORD"):
    os.environ[key] = ""
LITE = not os.environ.get("DATABASE_URL", "").startswith("postgres")
LITE_FILE = Path(tempfile.gettempdir()) / "dyeing_erp_test.db"
if LITE:
    os.environ["DATABASE_URL"] = f"sqlite:///{LITE_FILE.as_posix()}"

import pytest
from fastapi.testclient import TestClient

from app.api import auth_links
from app.auth.lockout import lockout
from app.auth.passwords import hash_password
from app.core.database import get_engine, reset_engine
from app.db.rows import run
from app.factory import create_app

TEAMS = ["office", "lab", "dyeing", "cropping", "dispatch", "manager"]
PASSWORD = "secret123"
HASH = hash_password(PASSWORD)


def wipe():
    if LITE:
        reset_engine()
        LITE_FILE.unlink(missing_ok=True)
        return
    with get_engine().connect() as conn, conn.begin():
        run(conn, "DROP SCHEMA IF EXISTS dye_test CASCADE")


@pytest.fixture
def app():
    wipe()
    lockout.reset()
    auth_links.throttle.reset()
    application = create_app()
    with TestClient(application):
        with get_engine().connect() as conn, conn.begin():
            for role in TEAMS:
                run(conn, "INSERT INTO people (name, role, username, email, password_hash, status) "
                          "VALUES (?, ?, ?, ?, ?, 'active')", (role.title(), role, role, f"{role}@test.local", HASH))
        yield application
    wipe()


@pytest.fixture
def login(app):
    """Return a signed-in client for a team's account."""
    clients = []

    def make(role: str) -> TestClient:
        client = TestClient(app)
        r = client.post("/api/login", json={"username": role, "password": PASSWORD})
        assert r.status_code == 200, r.text
        clients.append(client)
        return client

    yield make


@pytest.fixture
def anon(app):
    return TestClient(app)


@pytest.fixture
def plan(login):
    """Return a function that plans a 100 kg batch as the dyeing team, with its order, grey, recipe and machine behind it."""
    made = {}

    def post(client, path, body) -> int:
        r = client.post(path, json=body)
        assert r.status_code == 200, r.text
        return r.json()["id"]

    def make(**change) -> int:
        manager = login("manager")
        if not made:
            made["customer"] = post(manager, "/api/masters/customers", {"name": "Test Towels"})
            made["machine"] = post(manager, "/api/masters/machines", {"name": "Colour I", "capacity_kg": 250})
            oil = post(manager, "/api/masters/chemicals", {"name": "Wetting oil"})
            made["recipe"] = post(manager, "/api/recipes", {"customer_id": made["customer"], "shade": "Navy", "job_type": "Reactive", "baths": [
                {"lines": [{"chemical_id": oil, "amount": 1, "unit": "%"}, {"chemical_id": oil, "amount": 20, "unit": "GPL"}]}]})
        towel = {"customer_id": made["customer"], "product": "Bath towel", "qty_kg": 100}
        order = post(manager, "/api/orders", {**towel, "shade": "Navy", "finish": change.pop("finish", "Cropping")})
        grey = post(manager, "/api/inwards", {**towel, "items": [{"product": "Bath towel"}], "party_dc_no": "DC1", "rolls": 5})
        return post(login("dyeing"), "/api/lots", {"order_id": order, "inward_id": grey, "recipe_id": made["recipe"],
                                                   "machine_id": made["machine"], "grey_kg": 100, "rolls": 5, **change})

    return make
