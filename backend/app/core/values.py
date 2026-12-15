import re
from datetime import date

from app.core.errors import HttpError

NUMBER = re.compile(r"[0-9]+\.?[0-9]*|\.[0-9]+")
WHOLE = re.compile(r"[0-9]+")
TOO_BIG = 1_000_000


def number(value, label: str, whole: bool = False) -> float:
    """Return a typed number, or refuse it with a message naming the field."""
    text = str(value).strip()
    if not (WHOLE if whole else NUMBER).fullmatch(text):
        raise HttpError(400, f"{label} must be a {'whole number, like 7' if whole else 'number, like 120 or 120.5'}")
    if float(text) >= TOO_BIG:
        raise HttpError(400, f"{label} is too big")
    return float(text)


def iso_date(value, label: str) -> str:
    """Return a YYYY-MM-DD date, or refuse it with a message naming the field."""
    try:
        return date.fromisoformat(str(value).strip()).isoformat()
    except ValueError:
        raise HttpError(400, f"{label} must be a real date") from None
