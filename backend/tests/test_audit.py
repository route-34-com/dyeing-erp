"""The audit trail records every change with who, what and the values, never a secret; the dashboard sums the floor."""
import json
from urllib.parse import urlparse

from app.core.database import get_engine
from app.db.rows import rows


def test_lot_work_and_filters(login, plan):
    lot = plan()
    dyer, qc, m = login("dyeing"), login("qc"), login("manager")
    dyer.post(f"/api/lots/{lot}/start")
    dyer.post(f"/api/lots/{lot}/done", json={"data": {"operator": "Raju", "loading_kg": "98"}, "note": "two rolls wet"})
    m.post(f"/api/lots/{lot}/move", json={"stage": "dryer", "reason": "Urgent order"})
    m.put("/api/stages/qc", json={"target_hours": 4})
    out = m.get("/api/audit", params={"group": "lot"}).json()
    assert [e["action"] for e in out["entries"]] == ["lot.move", "lot.done", "lot.start", "lot.create"]
    done = out["entries"][1]
    assert done["label"] == "L-1001" and done["person_name"] == "Dyeing"
    assert done["details"]["entered"] == {"Machine operator": "Raju", "Loading weight (kg)": "98"} and done["details"]["sent_to"] == "Hydro"
    assert out["entries"][0]["details"] == {"from": "Hydro", "to": "Dryer", "reason": "Urgent order"}
    target = m.get("/api/audit", params={"group": "setting"}).json()["entries"][0]
    assert target["details"]["target_hours"] == {"from": 3, "to": 4.0}
    assert len(m.get("/api/audit", params={"q": "L-1001"}).json()["entries"]) == 4
    by_qc = m.get("/api/audit", params={"person": qc.get("/api/me").json()["id"]}).json()["entries"]
    assert [e["action"] for e in by_qc] == ["auth.login"]
    assert qc.get("/api/audit").status_code == 403


def test_paging(login):
    m = login("manager")
    for _ in range(3):
        m.put("/api/stages/qc", json={"target_hours": 4})
    first = m.get("/api/audit", params={"limit": 2}).json()
    second = m.get("/api/audit", params={"limit": 2, "before": first["next"]}).json()
    assert len(first["entries"]) == 2 and first["next"] and second["entries"][0]["id"] < first["entries"][-1]["id"] + 1


def test_no_secret_ever_reaches_the_log(login, anon):
    m = login("manager")
    link = m.post("/api/users/invite", json={"email": "s@example.com", "role": "lab", "name": "S"}).json()["link"]
    token = urlparse(link).fragment.removeprefix("t=")
    anon.post("/api/auth/accept-invite", json={"token": token, "username": "sam", "password": "topsecret9"})
    anon.post("/api/login", json={"username": "sam", "password": "wrong-pass-1"})
    with get_engine().connect() as conn:
        everything = json.dumps(rows(conn, "SELECT * FROM audit_log"))
    for secret in ("topsecret9", "wrong-pass-1", token, "password"):
        assert secret not in everything


def test_dashboard(login, plan):
    plan()
    d = login("manager").get("/api/dashboard").json()
    assert d["on_floor"] == 1 and d["kg_on_floor"] == 100 and d["late"] == 0
    assert d["by_stage"][0]["key"] == "dyeing" and d["by_stage"][0]["lots"] == 1
    assert d["recent"][0]["action"] == "lot.create"
    assert login("office").get("/api/dashboard").status_code == 403


def test_denied_attempts_and_opened_links_are_logged(login, anon, plan):
    lot, lab, m = plan(), login("lab"), login("manager")
    assert lab.post(f"/api/lots/{lot}/done", json={"data": {"operator": "X"}}).status_code == 403
    assert lab.get("/api/board").status_code == 403
    anon.post("/api/auth/forgot-password", json={"email": "ghost@example.com"})
    link = m.post("/api/users/invite", json={"email": "o@example.com", "role": "qc"}).json()["link"]
    anon.post("/api/auth/invite", json={"token": urlparse(link).fragment.removeprefix("t=")})
    entries = m.get("/api/audit", params={"limit": 50}).json()["entries"]
    denied = [e for e in entries if e["action"] == "access.denied"]
    assert {(e["person_name"], e["details"]["path"]) for e in denied} >= {
        ("Lab", f"/api/lots/{lot}/done"), ("Lab", "/api/board")}
    assert any(e["action"] == "user.invite_opened" and e["label"] == "o" for e in entries)
    assert any(e["action"] == "user.reset_requested" and e["details"].get("email") == "ghost@example.com" for e in entries)


def test_admin_account_from_settings(monkeypatch, anon):
    from app.core.config import get_settings
    from app.core.database import get_engine
    from app.services.access import ensure_admin

    monkeypatch.setattr(get_settings(), "admin_email", "Boss@Example.com")
    monkeypatch.setattr(get_settings(), "admin_password", "very-long-pass-1")
    with get_engine().connect() as conn, conn.begin():
        ensure_admin(conn)
        ensure_admin(conn)
    assert anon.post("/api/login", json={"username": "boss@example.com", "password": "very-long-pass-1"}).status_code == 200
    assert anon.get("/api/me").json()["role"] == "manager"


def test_dashboard_end_to_end(login, plan):
    lot, m = plan(), login("manager")
    m.post(f"/api/lots/{lot}/move", json={"stage": "qc"})
    m.post(f"/api/lots/{lot}/done", json={"data": {"result": "Pass"}})
    m.post(f"/api/lots/{lot}/done", json={"data": {"packed_kg": "95"}})
    m.post(f"/api/lots/{lot}/done", json={"data": {"dc_no": "D1"}})
    d = m.get("/api/dashboard").json()
    assert len(d["throughput"]) == 7 and d["throughput"][-1]["in"] == 1 and d["throughput"][-1]["out"] == 1
    assert d["dispatched_today"] == 1 and d["lead_time_hours"] is not None
    assert d["qc_first_pass"] == 100


def test_audit_csv_export(login, plan):
    plan()
    m = login("manager")
    r = m.get("/api/audit/export", params={"group": "lot"})
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert "attachment" in r.headers["content-disposition"]
    lines = r.text.strip().splitlines()
    assert lines[0] == "When (IST),Person,Action,Record,Details,IP" and "lot.create" in lines[1] and "L-1001" in lines[1]
    assert login("lab").get("/api/audit/export").status_code == 403
