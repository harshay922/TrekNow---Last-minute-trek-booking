"""Rule-based natural-language parser for the Trek Finder (no LLM, zero per-search cost).
It only extracts filters; results always come from the crawled event database."""

import re
from datetime import datetime, timedelta

from lib.catalog import CITIES, DESTINATIONS
from lib.ist import presets, today_ist, upcoming_weekday

WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
NUM_WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10}
MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec"


def _money(s: str) -> int:
    s = s.lower().replace(",", "").replace("₹", "").replace("rs.", "").replace("rs", "").replace("inr", "").strip()
    mult = 1000 if s.endswith("k") else 1
    return int(float(s.rstrip("k")) * mult)


def parse_query(text: str) -> dict:
    t = " " + re.sub(r"\s+", " ", text.lower()) + " "
    f: dict = {"city": None, "destination": None, "flexible_destination": False, "date_from": None, "date_to": None,
               "date_label": None, "min_price": None, "max_price": None, "difficulty": [], "travellers": None,
               "transport": None, "overnight": None, "one_day": None, "beginner": False, "availability": [], "alternatives": True}
    notes: list[str] = []
    pre = {p["key"]: p for p in presets()}
    today = today_ist()

    def set_range(a, b, label):
        f["date_from"], f["date_to"], f["date_label"] = a, b, label

    # ---- dates
    if "next weekend" in t:
        p = pre["next_weekend"]; set_range(p["date_from"], p["date_to"], "Next weekend")
    elif re.search(r"this weekend|weekend", t):
        p = pre["this_weekend"]; set_range(p["date_from"], p["date_to"], "This weekend")
    elif "day after tomorrow" in t:
        d = (today + timedelta(days=2)).isoformat(); set_range(d, d, "Day after tomorrow")
    elif "tomorrow" in t:
        p = pre["tomorrow"]; set_range(p["date_from"], p["date_to"], "Tomorrow")
    elif re.search(r"\btoday\b|\btonight\b", t):
        d = today.isoformat(); set_range(d, d, "Today")
    m = re.search(rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s*({MONTHS})[a-z]*\b|\b({MONTHS})[a-z]*\s+(\d{{1,2}})(?:st|nd|rd|th)?\b", t)
    if m and not f["date_from"]:
        dd, mon = (m.group(1), m.group(2)) if m.group(1) else (m.group(4), m.group(3))
        try:
            d = datetime.strptime(f"{int(dd)} {mon} {today.year}", "%d %b %Y").date()
            if d < today:
                d = d.replace(year=today.year + 1)
            set_range(d.isoformat(), d.isoformat(), d.strftime("%a %d %b"))
        except ValueError:
            pass
    if not f["date_from"]:
        for i, wd in enumerate(WEEKDAYS):
            if re.search(rf"\b(next\s+)?{wd}\b", t):
                d = upcoming_weekday(i, today)
                if re.search(rf"\bnext\s+{wd}\b", t) and d - today < timedelta(days=7):
                    d += timedelta(days=7)
                label = ("This " if d - today < timedelta(days=7) else "Next ") + wd.title()
                set_range(d.isoformat(), d.isoformat(), label)
                if re.search(rf"{wd}\s+night", t):
                    f["overnight"] = True
                    notes.append(f"'{wd.title()} night' → overnight trips that depart that night or run through it.")
                break
    if re.search(r"last[\s-]minute|right now|asap", t):
        f["availability"] = ["available", "limited"]
        if not f["date_from"]:
            set_range(today.isoformat(), (today + timedelta(days=3)).isoformat(), "Next 3 days")
        notes.append("Last-minute → only departures with seats confirmed on the organizer's booking calendar.")

    # ---- city
    for c in sorted(CITIES, key=len, reverse=True):
        if re.search(rf"\b(from|near|around|in|departing|leaving|pickup|pick-up)?\s*{re.escape(c.lower())}\b", t):
            if c == "Mumbai" and "navi mumbai" in t:
                continue
            f["city"] = c
            break
    if re.search(r"(mumbai|pune|thane|nashik)\s+pick\s?-?up|pick\s?-?up\s+(from|in)", t):
        f["transport"] = True

    # ---- destination
    if re.search(r"anywhere|surprise me|destination (does not|doesn't|dont|don't) matter|any trek|any destination|anything", t):
        f["flexible_destination"] = True
    else:
        for name, aliases, _region in DESTINATIONS:
            if any(re.search(rf"\b{re.escape(a.strip())}\b", t) for a in aliases):
                f["destination"] = name
                break
    if re.search(r"alternative|fully booked|sold out|if .* full", t):
        f["alternatives"] = True
        notes.append("Alternatives are on: if the destination has no confirmed seats, similar treks for the same dates are suggested.")

    # ---- budget
    m = re.search(r"between\s*(?:₹|rs\.?|inr)?\s*([\d,]+k?)\s*(?:and|to|-)\s*(?:₹|rs\.?|inr)?\s*([\d,]+k?)", t)
    if m:
        f["min_price"], f["max_price"] = _money(m.group(1)), _money(m.group(2))
    else:
        m = re.search(r"(?:under|below|less than|within|upto|up to|max|budget(?: of)?|cheaper than|<)\s*(?:₹|rs\.?|inr)?\s*([\d,]+k?)", t)
        if m:
            f["max_price"] = _money(m.group(1))
    if re.search(r"\bcheap|budget[- ]friendly|low budget", t) and not f["max_price"]:
        f["max_price"] = 1000

    # ---- difficulty
    if re.search(r"beginner|first[- ]time|newbie|easy going|for kids|family", t):
        f["beginner"] = True
        f["difficulty"] = ["Beginner", "Easy"]
    else:
        for word, val in [("easy", "Easy"), ("moderate", "Moderate"), ("medium", "Moderate"), ("difficult", "Difficult"),
                          ("hard", "Difficult"), ("challenging", "Difficult"), ("advanced", "Advanced"), ("tough", "Difficult")]:
            if re.search(rf"\b{word}\b", t) and val not in f["difficulty"]:
                f["difficulty"].append(val)

    # ---- travellers
    m = re.search(r"\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s*(people|persons?|pax|friends|of us|members|adults)\b", t) \
        or re.search(r"group of\s*(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)", t)
    if m:
        v = m.group(1)
        f["travellers"] = int(v) if v.isdigit() else NUM_WORDS[v]
    elif re.search(r"\bsolo\b|\balone\b|just me", t):
        f["travellers"] = 1
    elif re.search(r"\bcouple\b|\bme and my\b|\bwith my (wife|husband|partner|friend|girlfriend|boyfriend)\b", t):
        f["travellers"] = 2

    # ---- trip shape
    if re.search(r"overnight|night trek|camping|night stay|2 days|two days", t):
        f["overnight"] = True
    if re.search(r"one[- ]day|day trek|same day|day trip", t):
        f["one_day"] = True
        f["overnight"] = None if f["overnight"] is None else f["overnight"]
    if re.search(r"with transport|transport(ation)? included|bus|pickup and drop|pick up and drop", t):
        f["transport"] = True
    for kw, msg in [("waterfall", "waterfall"), ("fort", "fort"), ("rappelling", "rappelling"), ("monsoon", "monsoon"),
                    ("fireflies", "fireflies"), ("sunrise", "sunrise")]:
        if kw in t:
            notes.append(f"Special interest noted: '{msg}' — use the keyword filter to narrow results.")

    chips = []
    if f["city"]:
        chips.append({"key": "city", "label": f"From {f['city']}"})
    if f["date_label"]:
        chips.append({"key": "date", "label": f["date_label"]})
    if f["destination"]:
        chips.append({"key": "destination", "label": f["destination"]})
    if f["flexible_destination"]:
        chips.append({"key": "destination", "label": "Anywhere — Surprise me"})
    if f["max_price"]:
        chips.append({"key": "budget", "label": f"₹{f['min_price'] or 0:,}–₹{f['max_price']:,}" if f["min_price"] else f"Under ₹{f['max_price']:,}"})
    for d in f["difficulty"]:
        chips.append({"key": "difficulty", "label": d})
    if f["travellers"]:
        chips.append({"key": "travellers", "label": f"{f['travellers']} traveller{'s' if f['travellers'] > 1 else ''}"})
    if f["transport"]:
        chips.append({"key": "transport", "label": "Transport included"})
    if f["overnight"]:
        chips.append({"key": "overnight", "label": "Overnight"})
    if f["one_day"]:
        chips.append({"key": "one_day", "label": "One-day"})
    if f["availability"]:
        chips.append({"key": "availability", "label": "Seats confirmed"})
    if not chips:
        notes.append("Couldn't recognise specific filters — showing all upcoming treks. Try mentioning a day, city, budget or destination.")
    return {"filters": f, "chips": chips, "notes": notes}
