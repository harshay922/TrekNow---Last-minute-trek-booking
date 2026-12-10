"""Asia/Kolkata date helpers: every 'today' / 'this weekend' is computed here, server-side."""

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def now_ist() -> datetime:
    return datetime.now(IST)


def today_ist() -> date:
    return now_ist().date()


def upcoming_weekday(target: int, today: date | None = None) -> date:
    """Next date with weekday `target` (Mon=0..Sun=6), today included."""
    t = today or today_ist()
    return t + timedelta(days=(target - t.weekday()) % 7)


def presets(today: date | None = None) -> list[dict]:
    t = today or today_ist()
    sat = upcoming_weekday(5, t)
    sun = upcoming_weekday(6, t)
    if t.weekday() == 6:
        this_we = (t, t)
        next_we = (t + timedelta(days=6), t + timedelta(days=7))
    else:
        this_we = (sat, sat + timedelta(days=1))
        next_we = (sat + timedelta(days=7), sat + timedelta(days=8))
    tom = t + timedelta(days=1)
    rows = [
        ("tomorrow", "Tomorrow", tom, tom),
        ("this_saturday", "This Saturday", sat, sat),
        ("this_sunday", "This Sunday", sun, sun),
        ("this_weekend", "This Weekend", *this_we),
        ("next_weekend", "Next Weekend", *next_we),
    ]
    return [{"key": k, "label": lbl, "date_from": a.isoformat(), "date_to": b.isoformat()} for k, lbl, a, b in rows]


def preset_range(key: str) -> tuple[str, str] | None:
    for p in presets():
        if p["key"] == key:
            return p["date_from"], p["date_to"]
    return None
