"""Settings: target hours must be a number and a failed test email stays in the log."""


def test_target_hours_refuses_text(login):
    assert login("manager").put("/api/stages/qc", json={"target_hours": "soon"}).status_code == 400


def test_failed_test_email_is_logged(login, monkeypatch):
    from app.api import settings
    from app.services.mailer import MailError

    def broken(*_):
        raise MailError("down")

    monkeypatch.setattr(settings, "send_mail", broken)
    m = login("manager")
    assert m.post("/api/settings/email/test", json={"to": "a@example.com"}).status_code == 502
    entry = m.get("/api/audit", params={"group": "setting"}).json()["entries"][0]
    assert entry["action"] == "email.test" and entry["details"]["sent"] is False
