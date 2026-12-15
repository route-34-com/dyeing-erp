from datetime import date, datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))


def ist_today() -> date:
    """Return today's date in India."""
    return datetime.now(IST).date()


def ist_day_start(day: date) -> datetime:
    """Return the moment a day starts in India."""
    return datetime(day.year, day.month, day.day, tzinfo=IST)
