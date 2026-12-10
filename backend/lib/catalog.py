"""Static reference data: destinations, regions, pickup points, plus text-normalisation
helpers. This is general geography only — never event, price or contact data."""

import math
import re
from typing import Optional

CITIES = ["Mumbai", "Pune", "Nashik", "Thane", "Navi Mumbai"]
DIFFICULTIES = ["Beginner", "Easy", "Moderate", "Difficult", "Advanced"]

CITY_COORDS = {
    "Mumbai": (19.07, 72.88), "Thane": (19.20, 72.97), "Navi Mumbai": (19.03, 73.03),
    "Pune": (18.52, 73.86), "Nashik": (20.00, 73.79),
}
MUMBAI_METRO = {"Mumbai", "Thane", "Navi Mumbai"}

REGIONS = {
    "Nashik & Igatpuri": (19.95, 73.60),
    "Bhandardara & Akole": (19.55, 73.75),
    "Malshej & Junnar": (19.25, 73.80),
    "Thane & Kasara": (19.50, 73.40),
    "Karjat & Matheran": (18.95, 73.30),
    "Panvel & Raigad": (18.85, 73.20),
    "Lonavala & Maval": (18.75, 73.45),
    "Tamhini & Mulshi": (18.45, 73.42),
    "Pune & Sinhagad": (18.30, 73.70),
    "Satara & Mahabaleshwar": (17.70, 73.85),
    "Konkan Coast": (18.55, 72.93),
    "Maharashtra": (19.00, 73.60),
}

# (canonical name, aliases (lowercase), region)
DESTINATIONS: list[tuple[str, list[str], str]] = [
    ("Kalsubai Peak", ["kalsubai"], "Bhandardara & Akole"),
    ("Harihar Fort", ["harihar", "harshagad"], "Nashik & Igatpuri"),
    ("Harishchandragad", ["harishchandragad", "harishchandra gad", "harishchandragarh", "konkan kada"], "Malshej & Junnar"),
    ("Ratangad", ["ratangad"], "Bhandardara & Akole"),
    ("Alang Madan Kulang", ["alang", "madan", "kulang", "amk"], "Bhandardara & Akole"),
    ("Sandhan Valley", ["sandhan"], "Bhandardara & Akole"),
    ("Bhandardara", ["bhandardara", "samrad", "arthur lake"], "Bhandardara & Akole"),
    ("Rajgad Fort", ["rajgad"], "Pune & Sinhagad"),
    ("Torna Fort", ["torna"], "Pune & Sinhagad"),
    ("Sinhagad Fort", ["sinhagad", "k2s", "katraj to sinhagad"], "Pune & Sinhagad"),
    ("Lohagad Fort", ["lohagad"], "Lonavala & Maval"),
    ("Visapur Fort", ["visapur"], "Lonavala & Maval"),
    ("Rajmachi", ["rajmachi"], "Lonavala & Maval"),
    ("Tikona Fort", ["tikona"], "Lonavala & Maval"),
    ("Tung Fort", ["tung fort", "tungi"], "Lonavala & Maval"),
    ("Korigad", ["korigad"], "Lonavala & Maval"),
    ("Pawna Lake", ["pawna"], "Lonavala & Maval"),
    ("Kataldhar Waterfall", ["kataldhar"], "Lonavala & Maval"),
    ("Duke's Nose", ["duke's nose", "dukes nose"], "Lonavala & Maval"),
    ("Andharban", ["andharban"], "Tamhini & Mulshi"),
    ("Devkund Waterfall", ["devkund"], "Tamhini & Mulshi"),
    ("Tamhini Ghat", ["tamhini"], "Tamhini & Mulshi"),
    ("Kalavantin Durg", ["kalavantin"], "Panvel & Raigad"),
    ("Prabalgad", ["prabalgad", "prabalmachi"], "Panvel & Raigad"),
    ("Irshalgad", ["irshalgad"], "Panvel & Raigad"),
    ("Sudhagad", ["sudhagad"], "Panvel & Raigad"),
    ("Mrugagad", ["mrugagad"], "Panvel & Raigad"),
    ("Raigad Fort", ["raigad fort"], "Panvel & Raigad"),
    ("Peb Fort (Vikatgad)", ["vikatgad", "peb fort"], "Karjat & Matheran"),
    ("Matheran", ["matheran"], "Karjat & Matheran"),
    ("Kothaligad", ["kothaligad", "peth fort"], "Karjat & Matheran"),
    ("Bhimashankar", ["bhimashankar"], "Karjat & Matheran"),
    ("Dhak Bahiri", ["dhak bahiri"], "Karjat & Matheran"),
    ("Sondai Fort", ["sondai"], "Karjat & Matheran"),
    ("Kondana Caves", ["kondana"], "Karjat & Matheran"),
    ("Chanderi Fort", ["chanderi"], "Thane & Kasara"),
    ("Mahuli Fort", ["mahuli"], "Thane & Kasara"),
    ("Tandulwadi Fort", ["tandulwadi"], "Thane & Kasara"),
    ("Naneghat", ["naneghat", "nane ghat"], "Malshej & Junnar"),
    ("Aadrai Jungle Trek", ["aadrai", "adrai"], "Malshej & Junnar"),
    ("Kalu Waterfall", ["kalu waterfall", "kalu "], "Malshej & Junnar"),
    ("Malshej Ghat", ["malshej"], "Malshej & Junnar"),
    ("Jivdhan Fort", ["jivdhan"], "Malshej & Junnar"),
    ("Shivneri Fort", ["shivneri"], "Malshej & Junnar"),
    ("Anjaneri", ["anjaneri"], "Nashik & Igatpuri"),
    ("Brahmagiri", ["brahmagiri"], "Nashik & Igatpuri"),
    ("Salher Fort", ["salher"], "Nashik & Igatpuri"),
    ("Dhodap Fort", ["dhodap"], "Nashik & Igatpuri"),
    ("Ramshej Fort", ["ramshej"], "Nashik & Igatpuri"),
    ("Igatpuri", ["igatpuri"], "Nashik & Igatpuri"),
    ("Kaas Plateau", ["kaas"], "Satara & Mahabaleshwar"),
    ("Revdanda / Alibaug", ["revdanda", "alibaug"], "Konkan Coast"),
]

# pickup point -> departure city (None = meeting point, not a city departure)
PICKUPS: dict[str, Optional[str]] = {
    "Dadar": "Mumbai", "CSMT": "Mumbai", "Andheri": "Mumbai", "Borivali": "Mumbai", "Ghatkopar": "Mumbai",
    "Kurla": "Mumbai", "Sion": "Mumbai", "Mulund": "Mumbai", "Bandra": "Mumbai",
    "Thane": "Thane", "Kalyan": "Thane", "Kasara": "Thane", "Dombivli": "Thane", "Badlapur": "Thane",
    "Vashi": "Navi Mumbai", "Panvel": "Navi Mumbai", "Kharghar": "Navi Mumbai", "Nerul": "Navi Mumbai",
    "Belapur": "Navi Mumbai", "Swargate": "Pune", "Shivajinagar": "Pune", "Wakad": "Pune",
    "Hinjewadi": "Pune", "Pune Station": "Pune", "Chandni Chowk": "Pune", "Nashik Road": "Nashik",
    "Karjat": None, "Lonavala": None, "Igatpuri": None,
}

OTHER_STATES = re.compile(
    r"\b(gujarat|rajasthan|himachal|kerala|goa|karnataka|uttarakhand|meghalaya|kashmir|ladakh|leh|sikkim|"
    r"bhutan|nepal|thailand|vietnam|bali|spiti|manali|tamil nadu|pondicherry|madhya pradesh|assam|delhi)\b",
    re.I,
)
OUTDOOR = re.compile(
    r"\b(trek|trekking|hike|hiking|fort|peak|valley|waterfall|jungle|ghat|caves?|camping|camp|kada|"
    r"gad|durg|plateau|rappelling|night trek|summit|trail)\b|gad\b",
    re.I,
)


def match_destination(text: str) -> Optional[tuple[str, str]]:
    t = f" {text.lower()} "
    for name, aliases, region in DESTINATIONS:
        for a in aliases:
            if a in t:
                return name, region
    return None


def destination_by_name(name: str) -> Optional[tuple[str, list[str], str]]:
    n = name.strip().lower()
    for d in DESTINATIONS:
        if d[0].lower() == n or n in d[1]:
            return d
    hit = match_destination(n)
    if hit:
        return next(d for d in DESTINATIONS if d[0] == hit[0])
    return None


def clean_title_destination(title: str) -> str:
    t = re.sub(r"\b(20\d\d|trek(king)?|camping|and|&|from|mumbai|pune|tour|package|near|best|one day|night)\b", " ", title, flags=re.I)
    t = re.sub(r"[|\-–—:,()]+", " ", t)
    t = re.sub(r"\s+", " ", t).strip()
    return t.title()[:60] or title[:60]


def region_from_location(text: str) -> str:
    t = text.lower()
    for key, region in [
        ("nashik", "Nashik & Igatpuri"), ("igatpuri", "Nashik & Igatpuri"), ("trimbak", "Nashik & Igatpuri"),
        ("bhandardara", "Bhandardara & Akole"), ("akole", "Bhandardara & Akole"), ("ahmednagar", "Bhandardara & Akole"),
        ("junnar", "Malshej & Junnar"), ("malshej", "Malshej & Junnar"), ("lonavala", "Lonavala & Maval"),
        ("maval", "Lonavala & Maval"), ("karjat", "Karjat & Matheran"), ("matheran", "Karjat & Matheran"),
        ("panvel", "Panvel & Raigad"), ("raigad", "Panvel & Raigad"), ("mulshi", "Tamhini & Mulshi"),
        ("tamhini", "Tamhini & Mulshi"), ("velhe", "Pune & Sinhagad"), ("pune", "Pune & Sinhagad"),
        ("satara", "Satara & Mahabaleshwar"), ("mahabaleshwar", "Satara & Mahabaleshwar"),
        ("kasara", "Thane & Kasara"), ("thane", "Thane & Kasara"), ("shahapur", "Thane & Kasara"),
        ("alibaug", "Konkan Coast"), ("revdanda", "Konkan Coast"),
    ]:
        if key in t:
            return region
    return "Maharashtra"


def normalize_difficulty(text: str) -> Optional[str]:
    m = re.search(r"(?:difficulty|grade)(?:\s*level)?\s*[:\-–]?\s*([a-z ]{3,30})", text, re.I)
    if not m:
        return None
    v = m.group(1).lower()
    if "beginner" in v:
        return "Beginner"
    if "easy" in v and "moderate" in v:
        return "Easy"
    if "easy" in v:
        return "Easy"
    if "moderate" in v or "medium" in v:
        return "Moderate"
    if "difficult" in v or "hard" in v or "tough" in v:
        return "Difficult"
    if "advanced" in v or "extreme" in v or "technical" in v:
        return "Advanced"
    return None


def normalize_phone(raw: str) -> Optional[str]:
    d = re.sub(r"\D", "", raw or "")
    if d.startswith("0091"):
        d = d[4:]
    elif len(d) == 12 and d.startswith("91"):
        d = d[2:]
    elif len(d) == 11 and d.startswith("0"):
        d = d[1:]
    if len(d) == 10 and d[0] in "6789":
        return f"+91{d}"
    if len(d) == 10:  # landline with STD code
        return f"+91{d}"
    return None


def infer_departures(title: str, option_text: str, description: str) -> tuple[list[str], list[str]]:
    """Departure cities + pickup points explicitly mentioned by the organizer's own text."""
    cities: set[str] = set()
    head = f"{title} {option_text}"
    for c in CITIES:
        if re.search(rf"\b{re.escape(c)}\b", head, re.I):
            cities.add(c)
    for c in CITIES:
        if re.search(rf"\bfrom\s+{re.escape(c)}\b", description, re.I):
            cities.add(c)
    if "Navi Mumbai" in cities and not re.search(r"(?<!navi )\bmumbai\b", head + " " + description[:400], re.I):
        cities.discard("Mumbai")
    pickups: list[str] = []
    text = f"{head} {description}"
    for p, city in PICKUPS.items():
        if re.search(rf"\b{re.escape(p)}\b", text, re.I):
            pickups.append(p)
            if city:
                cities.add(city)
    return sorted(cities), pickups[:10]


def haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1 = map(math.radians, a)
    lat2, lon2 = map(math.radians, b)
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))
