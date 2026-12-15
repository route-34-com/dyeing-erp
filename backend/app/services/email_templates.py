from datetime import datetime, timezone
from html import escape

from app.core.clock import IST

PRODUCT = "Evergreen Fabric Process"
INK = "#0c3c3a"
INK_SOFT = "#16605b"
SAND = "#ffeddf"
LOGO_CID = "evergreen-logo"
FONT = "'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
TEAM_NAMES = {"office": "Office", "lab": "Lab", "dyeing": "Dyeing", "finishing": "Hydro & dryer", "cropping": "Cropping",
              "qc": "Checking", "dispatch": "Packing & delivery", "manager": "Manager"}


def ist_stamp(moment: datetime | None = None) -> str:
    """Return e.g. 'September 07, 2026 at 06:41 PM IST'."""
    return (moment or datetime.now(timezone.utc)).astimezone(IST).strftime("%B %d, %Y at %I:%M %p IST")


def badge(label: str) -> str:
    return (f'<span style="display:inline-block;background:{SAND};color:{INK};font-size:12px;font-weight:700;'
            f'letter-spacing:2px;text-transform:uppercase;padding:8px 18px;border-radius:999px">{escape(label)}</span>')


def button(label: str, link: str) -> str:
    return (f'<a href="{escape(link)}" style="display:inline-block;background-color:{INK};'
            f'background-image:linear-gradient(90deg,{INK},{INK_SOFT});color:#ffffff;font-size:16px;font-weight:700;'
            f'text-decoration:none;padding:16px 44px;border-radius:10px">{escape(label)}</a>')


def layout(label: str, title: str, body_html: str, footer: list[str], action: tuple[str, str] | None = None) -> str:
    """Wrap an email in the Dye House card: mark, badge, title, message, button, footer, sent time."""
    cta = (f'<tr><td align="center" style="padding:8px 0 32px">{button(*action)}</td></tr>'
           f'<tr><td align="center" style="padding:0 40px 28px;font-size:12px;color:#9ca3af;line-height:1.6">'
           f'Button not working? Paste this link into your browser:<br>'
           f'<a href="{escape(action[1])}" style="color:{INK};word-break:break-all">{escape(action[1])}</a></td></tr>'
           ) if action else ""
    notes = "".join(f"<div>{escape(line)}</div>" for line in footer)
    return f"""<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;padding:0;background:#f3f4f6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;font-family:{FONT}">
<tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e5e7eb;border-radius:18px">
<tr><td align="center" style="background:{INK};border-radius:17px 17px 0 0;padding:26px 40px">
<img src="cid:{LOGO_CID}" width="72" alt="Evergreen" style="display:block;width:72px;height:auto;border:0;border-radius:14px">
<div style="margin-top:12px;font-size:20px;font-weight:700;color:#ffffff">Evergreen Fabric Process</div>
<div style="margin-top:8px;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:{SAND}">Dye House ERP</div></td></tr>
<tr><td align="center" style="padding:24px 40px 0">{badge(label)}</td></tr>
<tr><td align="center" style="padding:24px 40px 0;font-size:30px;font-weight:800;color:#111827;line-height:1.25">{escape(title)}</td></tr>
<tr><td align="center" style="padding:18px 48px 28px;font-size:16px;color:#4b5563;line-height:1.7">{body_html}</td></tr>
{cta}
<tr><td style="padding:0 40px"><div style="border-top:1px solid #e5e7eb"></div></td></tr>
<tr><td align="center" style="padding:24px 40px 8px;font-size:13px;color:#9ca3af;line-height:1.7">{notes}</td></tr>
<tr><td align="center" style="padding:8px 40px 32px;font-size:12px;color:#c4c8cf">Sent on {ist_stamp()}</td></tr>
</table>
<div style="padding:20px 16px 0;font-size:12px;color:#9ca3af">Evergreen Fabric Process Pvt Ltd · Pachankattupalayam, Tiruppur</div>
</td></tr></table></body></html>"""


def access_box(team: str, lines: list[str]) -> str:
    """Return the 'What you can do' list shown in an invitation."""
    items = "".join(f'<li style="margin:4px 0">{escape(line)}</li>' for line in lines)
    return (f'<div style="margin:22px auto 0;max-width:420px;text-align:left;background:#f7f7f5;border:1px solid #ececea;'
            f'border-radius:12px;padding:16px 20px;font-size:14px;color:#374151;line-height:1.5">'
            f'<div style="font-weight:700;color:{INK};margin-bottom:6px">What you can do as {escape(team)}</div>'
            f'<ul style="margin:0;padding-left:18px">{items}</ul></div>')


def invite_email(name: str | None, inviter: str, role: str, link: str, access: list[str] | None = None) -> tuple[str, str, str]:
    """Return subject, HTML and text of an invitation."""
    team = TEAM_NAMES.get(role, role)
    article = "an" if team[0].lower() in "aeiou" else "a"
    hello = f"Hi {escape(name)}, " if name else ""
    body = (f"{hello}<b>{escape(inviter)}</b> has invited you to join the team as {article} <b>{escape(team)}</b>. "
            "Click the button below to securely set your password and activate your account."
            + (access_box(team, access) if access else ""))
    html = layout("Invitation", f"Welcome to {PRODUCT}", body,
                  ["This link will expire in 7 days.", "If you didn't expect this invitation, you can safely ignore this email."],
                  ("Accept Invitation", link))
    can_do = "".join(f"\n- {line}" for line in access or [])
    text = (f"{inviter} has invited you to join {PRODUCT} as {article} {team}.\n\nWhat you can do:{can_do}\n\n"
            f"Set your password: {link}\n\nThis link will expire in 7 days.")
    return f"You've been invited to join {PRODUCT}", html, text


def reset_email(link: str) -> tuple[str, str, str]:
    """Return subject, HTML and text of a password reset."""
    body = (f"We received a request to reset the password for your <b>{PRODUCT}</b> account. "
            "Click the button below to choose a new password.")
    html = layout("Security", "Reset Password", body,
                  ["This link will expire in 1 hour.", "If you didn't request a password reset, you can safely ignore this email."],
                  ("Reset Password", link))
    text = f"Reset your {PRODUCT} password: {link}\n\nThis link will expire in 1 hour."
    return f"Reset your {PRODUCT} password", html, text


def test_email(sender: str) -> tuple[str, str, str]:
    """Return subject, HTML and text of the settings page's test email."""
    body = f"<b>{escape(sender)}</b> sent this from Settings to check that {PRODUCT} can send email."
    html = layout("Test", "Email is working", body, ["Invitations and password resets will arrive like this."])
    return f"{PRODUCT} test email", html, f"{sender} sent this to check that {PRODUCT} can send email."
