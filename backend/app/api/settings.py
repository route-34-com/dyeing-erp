from fastapi import APIRouter, Body

from app.api.deps import Conn, allowed

Manager = allowed("settings.manage")
from app.core.errors import HttpError
from app.services.access import clean_email
from app.services.audit import record, record_refused
from app.services.email_templates import test_email
from app.services.mailer import MailError, email_status, send_mail

router = APIRouter(prefix="/api/settings")


@router.get("/email")
def email(_: Manager):
    return email_status()


@router.post("/email/test")
def email_test(person: Manager, conn: Conn, body: dict = Body(...)):
    to = clean_email(body.get("to") or person.get("email"))
    try:
        sent = send_mail(to, *test_email(person["name"]))
    except MailError as exc:
        record_refused(person, "email.test", None, None, to, {"to": to, "sent": False}, person["ip"])
        raise HttpError(502, "The email could not be sent. Check the SMTP settings.") from exc
    if not sent:
        raise HttpError(400, "Email is not set up. Add the SMTP settings first.")
    record(conn, person, "email.test", None, None, to, {"to": to, "sent": True}, person["ip"])
    return {"ok": True, "to": to}
