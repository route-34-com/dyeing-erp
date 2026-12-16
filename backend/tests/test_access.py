"""Invites, joining, password resets, user changes and the last-manager guard."""
from urllib.parse import urlparse

EXPIRED = "This link has expired or was already used. Ask for a new one."


def token_of(link: str) -> str:
    return urlparse(link).fragment.removeprefix("t=")


def invite(m, email="ravi@example.com", role="dyeing", name="Ravi"):
    r = m.post("/api/users/invite", json={"email": email, "name": name, "role": role})
    assert r.status_code == 200, r.text
    return r.json()


def test_invite_without_email_returns_link_and_join_signs_in(login, anon):
    m = login("manager")
    out = invite(m)
    assert out["emailed"] is False and "/invite#t=" in out["link"]
    token = token_of(out["link"])
    details = anon.post("/api/auth/invite", json={"token": token}).json()
    assert {k: details[k] for k in ("email", "name", "role", "team")} == {
        "email": "ravi@example.com", "name": "Ravi", "role": "dyeing", "team": "Supervisor"}
    assert "Start and finish batches at Supervisor" in details["access"]
    r = anon.post("/api/auth/accept-invite", json={"token": token, "username": "ravi", "password": "longpass1"})
    assert r.status_code == 200, r.text
    assert anon.get("/api/me").json()["role"] == "dyeing"
    again = anon.post("/api/auth/accept-invite", json={"token": token, "username": "ravi2", "password": "longpass1"})
    assert again.status_code == 400 and again.json()["error"] == EXPIRED
    users = {u["email"]: u for u in m.get("/api/users").json()}
    assert users["ravi@example.com"]["status"] == "active" and users["ravi@example.com"]["username"] == "ravi"


def test_invite_checks(login):
    m = login("manager")
    assert m.post("/api/users/invite", json={"email": "bad", "role": "lab"}).status_code == 400
    assert m.post("/api/users/invite", json={"email": "lab@test.local", "role": "lab"}).json()["error"].endswith(
        "already has an account")
    assert m.post("/api/users/invite", json={"email": "x@y.zz", "role": "boss"}).status_code == 400
    assert login("lab").post("/api/users/invite", json={"email": "x@y.zz", "role": "lab"}).status_code == 403


def test_invited_person_cannot_sign_in_yet(login, anon):
    invite(login("manager"), email="new@example.com")
    r = anon.post("/api/login", json={"username": "new@example.com", "password": "anything1"})
    assert r.status_code == 401


def test_smtp_failure_still_gives_link(login, monkeypatch):
    from app.services import access, mailer

    def broken(*_):
        raise mailer.MailError("down")

    monkeypatch.setattr(access, "send_mail", broken)
    out = invite(login("manager"), email="z@example.com")
    assert out["emailed"] is False and out["link"] and "could not be sent" in out["warning"]


def test_sent_email_uses_card_and_link(login, monkeypatch):
    from app.services import access

    sent = []
    monkeypatch.setattr(access, "send_mail", lambda to, subject, html, text: sent.append((to, subject, html)) or True)
    out = invite(login("manager"), email="q@example.com", role="cropping", name="Qadir")
    assert out == {"id": out["id"], "emailed": True}
    to, subject, html = sent[0]
    assert to == "q@example.com" and subject == "You've been invited to join Evergreen Fabric Process"
    assert "INVITATION" in html.upper() and "Accept Invitation" in html and "/invite#t=" in html
    assert "expire in 7 days" in html and "Sent on" in html and "IST" in html


def test_last_manager_guard(login):
    m = login("manager")
    me = m.get("/api/me").json()["id"]
    assert m.put(f"/api/users/{me}", json={"role": "lab"}).json()["error"].startswith("Keep at least one active manager")
    assert m.put(f"/api/users/{me}", json={"status": "disabled"}).status_code == 400
    assert m.delete(f"/api/users/{me}").status_code == 400


def test_change_team_signs_person_out(login):
    m, lab = login("manager"), login("lab")
    lab_id = lab.get("/api/me").json()["id"]
    assert m.put(f"/api/users/{lab_id}", json={"role": "cropping", "name": "Lab person"}).status_code == 200
    assert lab.get("/api/me").status_code == 401
    assert m.put(f"/api/users/{lab_id}", json={"status": "disabled"}).status_code == 200
    assert m.delete(f"/api/users/{lab_id}").status_code == 200
    assert lab_id not in [u["id"] for u in m.get("/api/users").json()]


def test_reset_link_and_forgot_password(login, anon, monkeypatch):
    from app.core.config import get_settings
    from app.services import access

    m, qc = login("manager"), login("cropping")
    qc_id = qc.get("/api/me").json()["id"]
    link = m.post(f"/api/users/{qc_id}/reset-link").json()["link"]
    assert anon.post("/api/auth/reset-password", json={"token": token_of(link), "password": "short"}).status_code == 400
    assert anon.post("/api/auth/reset-password", json={"token": token_of(link), "password": "newpass99"}).status_code == 200
    assert qc.get("/api/me").status_code == 401
    assert anon.post("/api/login", json={"username": "cropping", "password": "newpass99"}).status_code == 200
    assert anon.post("/api/auth/reset-password", json={"token": token_of(link), "password": "newpass99"}).json()[
        "error"] == EXPIRED

    sent = []
    monkeypatch.setattr(access, "send_mail", lambda to, subject, html, text: sent.append((to, subject)) or True)
    monkeypatch.setattr(get_settings(), "app_url", "https://dye.example")
    monkeypatch.setattr(access, "email_ready", lambda: True)
    answer = anon.post("/api/auth/forgot-password", json={"email": "Cropping@test.local"}).json()["message"]
    unknown = anon.post("/api/auth/forgot-password", json={"email": "nobody@test.local"}).json()["message"]
    assert answer == unknown and sent == [("cropping@test.local", "Reset your Evergreen Fabric Process password")]


def test_roles_describe_access_and_invite_shows_it(login, anon, monkeypatch):
    from app.services import access

    m = login("manager")
    roles = {r["key"]: r for r in m.get("/api/roles").json()}
    assert roles["dyeing"]["name"] == "Supervisor" and "Start and finish batches at Supervisor" in roles["dyeing"]["access"]
    assert "Invite people and manage accounts" in roles["manager"]["access"]
    assert roles["dyeing"]["permissions"]["lots.create"] is True and roles["lab"]["permissions"]["lots.create"] is False
    sent = []
    monkeypatch.setattr(access, "send_mail", lambda to, subject, html, text: sent.append(html) or True)
    m.post("/api/users/invite", json={"email": "d@example.com", "role": "dyeing"})
    assert "Start and finish batches at Supervisor" in sent[0]
    me = login("dyeing").get("/api/me").json()
    assert me["permissions"]["board.view"] is False and me["permissions"]["lots.work"] is True
