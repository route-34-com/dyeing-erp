import logging
import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import BACKEND_DIR, get_settings
from app.services.email_templates import LOGO_CID

log = logging.getLogger("dye.mail")
TIMEOUT_SECONDS = 20
LOGO = BACKEND_DIR / "app" / "assets" / "email-logo.png"


class MailError(Exception):
    """The email could not be handed to the SMTP server."""


def email_status() -> dict:
    """Return whether email is set up, without any secret."""
    s = get_settings()
    return {"configured": bool(s.smtp_host and s.smtp_from), "host": s.smtp_host or None,
            "from": s.smtp_from or None, "app_url": s.app_url or None}


def send_mail(to: str, subject: str, html: str, text: str) -> bool:
    """Send one email; False when email is not set up, MailError when sending fails."""
    s = get_settings()
    if not email_status()["configured"]:
        return False
    message = EmailMessage()
    message["From"] = s.smtp_from
    message["To"] = to
    message["Subject"] = subject
    message.set_content(text)
    message.add_alternative(html, subtype="html")
    if f"cid:{LOGO_CID}" in html and LOGO.exists():
        message.get_payload()[1].add_related(LOGO.read_bytes(), "image", "png", cid=f"<{LOGO_CID}>",
                                             disposition="inline", filename="evergreen.png")
    try:
        if s.smtp_tls == "ssl":
            server = smtplib.SMTP_SSL(s.smtp_host, s.smtp_port, timeout=TIMEOUT_SECONDS,
                                      context=ssl.create_default_context())
        else:
            server = smtplib.SMTP(s.smtp_host, s.smtp_port, timeout=TIMEOUT_SECONDS)
        with server:
            if s.smtp_tls == "starttls":
                server.starttls(context=ssl.create_default_context())
            if s.smtp_user:
                server.login(s.smtp_user, s.smtp_password)
            server.send_message(message)
    except (smtplib.SMTPException, OSError) as exc:
        log.warning("Email to %s failed: %s", to, exc)
        raise MailError("The email could not be sent.") from exc
    return True
