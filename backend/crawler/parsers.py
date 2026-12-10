"""HTML parsers for organizer websites. Everything parsed here is untrusted text: it is only
pattern-matched into typed fields; nothing in a page can change crawler behaviour."""

import json
import re
from typing import Any, Optional
from urllib.parse import urljoin, urlparse

from bs4 import BeautifulSoup

from lib.catalog import normalize_phone

TOUR_PATH = re.compile(r"^/tours/[a-z0-9][a-z0-9\-]*/?$")
COLLECTION_HINT = re.compile(r"trek|sahyadri|weekend|one-day|upcoming|camping|monsoon|night|maharashtra|waterfall|fort|mumbai|pune|nashik", re.I)
EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")
IG_RESERVED = {"p", "reel", "reels", "explore", "stories", "accounts", "tv", "about", "developer", "direct"}


def _text(el) -> str:
    return re.sub(r"\s+", " ", el.get_text(" ", strip=True)).strip() if el else ""


def _host(u: str) -> str:
    return urlparse(u).netloc.lower().removeprefix("www.")


def json_ld(soup: BeautifulSoup) -> list[dict]:
    out: list[dict] = []
    for s in soup.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(s.string or s.get_text() or "")
        except (json.JSONDecodeError, TypeError):
            continue
        items = data if isinstance(data, list) else data.get("@graph", [data]) if isinstance(data, dict) else []
        out.extend(i for i in items if isinstance(i, dict))
    return out


def is_vacationlabs(html: str) -> bool:
    return "vl-prod-static" in html and "/tours/" in html


def site_links(html: str, base_url: str) -> tuple[set[str], set[str]]:
    soup = BeautifulSoup(html, "lxml")
    host = _host(base_url)
    tours, colls = set(), set()
    for a in soup.find_all("a", href=True):
        u = urljoin(base_url, a["href"].split("?")[0].split("#")[0])
        p = urlparse(u)
        if _host(u) != host or p.scheme not in ("http", "https"):
            continue
        if TOUR_PATH.match(p.path):
            tours.add(f"{p.scheme}://{p.netloc}{p.path.rstrip('/')}")
        elif p.path.startswith("/collections/") and COLLECTION_HINT.search(p.path):
            colls.add(f"{p.scheme}://{p.netloc}{p.path.rstrip('/')}")
    return tours, colls


def extract_contacts(html: str, base_url: str) -> dict[str, Any]:
    soup = BeautifulSoup(html, "lxml")
    phones: list[str] = []
    emails: list[str] = []
    whatsapp = instagram = None
    for a in soup.find_all("a", href=True):
        h = a["href"].strip()
        low = h.lower()
        if low.startswith("tel:"):
            n = normalize_phone(h[4:])
            if n and n not in phones:
                phones.append(n)
        elif low.startswith("mailto:"):
            e = h[7:].split("?")[0].strip().lower()
            if EMAIL_RE.match(e) and e not in emails:
                emails.append(e)
        elif "wa.me/" in low or "whatsapp.com/send" in low:
            m = re.search(r"(?:wa\.me/|phone=)(\+?\d[\d\s]{9,14})", h)
            if m and not whatsapp:
                whatsapp = normalize_phone(m.group(1))
        elif "instagram.com/" in low and not instagram:
            m = re.match(r"https?://(?:www\.)?instagram\.com/([A-Za-z0-9_.]{2,30})/?$", h.split("?")[0])
            if m and m.group(1).lower() not in IG_RESERVED:
                instagram = m.group(1)
    logo = None
    for img in soup.find_all("img", src=True):
        if "logo" in (img.get("src", "") + " " + (img.get("alt") or "")).lower():
            logo = urljoin(base_url, img["src"])
            break
    address = None
    for item in json_ld(soup):
        if item.get("@type") in ("Organization", "LocalBusiness", "TravelAgency"):
            if isinstance(item.get("telephone"), str):
                n = normalize_phone(item["telephone"])
                if n and n not in phones:
                    phones.append(n)
            if isinstance(item.get("email"), str) and EMAIL_RE.match(item["email"].strip()):
                emails.append(item["email"].strip().lower())
            addr = item.get("address")
            if isinstance(addr, dict):
                address = ", ".join(str(addr.get(k)) for k in ("streetAddress", "addressLocality", "addressRegion") if addr.get(k))
            elif isinstance(addr, str):
                address = addr
    return {
        "phones": phones[:4],
        "email": emails[0] if emails else None,
        "whatsapp": whatsapp,
        "instagram_handle": instagram,
        "instagram_url": f"https://www.instagram.com/{instagram}/" if instagram else None,
        "logo_url": logo,
        "address": address,
    }


def _sections(content) -> list[dict]:
    if not content:
        return []
    sections: list[dict] = []
    cur: Optional[dict] = None
    for el in content.find_all(["h1", "h2", "h3", "h4", "h5", "p", "li"]):
        if el.name == "p" and el.find_parent("li"):
            continue
        txt = _text(el)
        if not txt:
            continue
        strong = el.find(["strong", "b"])
        is_heading = el.name.startswith("h") or (el.name == "p" and strong and len(_text(strong)) >= len(txt) - 2 and len(txt) < 80)
        if is_heading:
            cur = {"heading": txt[:80], "items": []}
            sections.append(cur)
        else:
            if cur is None:
                cur = {"heading": "Details", "items": []}
                sections.append(cur)
            if len(cur["items"]) < 25:
                cur["items"].append(txt[:300])
    return [s for s in sections if s["items"]][:8]


def parse_vl_tour(html: str, url: str) -> dict[str, Any]:
    soup = BeautifulSoup(html, "lxml")
    trip = next((i for i in json_ld(soup) if i.get("@type") in ("TouristTrip", "Product")), {})
    name = (trip.get("name") or _text(soup.find("h1")) or "").strip()
    overview = soup.select_one("#overview .content") or soup.select_one("#overview")
    description = _text(overview)
    if description.lower().startswith("overview "):
        description = description[9:]
    og = soup.find("meta", property="og:image")
    images = []
    for img in soup.select("#photo_gallery img"):
        src = img.get("src")
        if src and src.startswith("https://") and src not in images:
            images.append(src)
    dur = soup.select_one(".trip-line-items .trip-duration") or soup.select_one(".trip-duration")
    loc = soup.select_one(".trip-line-items .trip-location") or soup.select_one("#pickup_point .address")
    avail_hint = soup.select_one(".trip-line-items .trip-availability")
    inclusions = [_text(li) for li in soup.select("#inclusions_exclusions .inclusions li") if _text(li)]
    exclusions = [_text(li) for li in soup.select("#inclusions_exclusions .exclusions li") if _text(li)]
    notes = _sections(soup.select_one("#highlights .content") or soup.select_one("#highlights"))
    key = re.search(r"trip_key=(\d+)", html)
    offer_price = None
    offers = trip.get("offers")
    if isinstance(offers, dict):
        offers = [offers]
    if isinstance(offers, list):
        prices = [float(o["price"]) for o in offers if isinstance(o, dict) and str(o.get("price", "")).replace(".", "", 1).isdigit()]
        offer_price = min(prices) if prices else None
    return {
        "name": name,
        "description": description[:1800] or (trip.get("description") or "")[:1800],
        "image_url": og["content"].replace("&amp;", "&") if og and og.get("content") else (images[0] if images else None),
        "images": images[:6],
        "duration": _text(dur) or None,
        "location_text": _text(loc) or None,
        "listing_dates": _text(avail_hint) or None,
        "inclusions": inclusions[:20],
        "exclusions": exclusions[:20],
        "notes": notes,
        "trip_key": key.group(1) if key else None,
        "offer_price": offer_price,
        "full_text": _text(soup.select_one("main") or soup.body)[:20000],
    }


def parse_vl_booking(html: str) -> Optional[dict[str, Any]]:
    """Departure calendar embedded in a Vacation Labs booking page:
    depDateCache.load({date: {option: [[starts_at, ends_at, min_pax, available_seats, total_capacity, pricing_group_id]]}}, [fields])."""
    i = html.find("depDateCache.load(")
    if i < 0:
        return None
    dec = json.JSONDecoder()
    try:
        dates, end = dec.raw_decode(html, html.index("{", i))
        fields, _ = dec.raw_decode(html, html.index("[", end))
    except (ValueError, json.JSONDecodeError):
        return None
    idx = {f: n for n, f in enumerate(fields)}
    need = {"starts_at", "ends_at", "available_seats", "total_capacity", "pricing_group_id"}
    if not need.issubset(idx):
        return None
    pricings: dict[str, list[dict]] = {}
    for m in re.finditer(r'\{"channel_pricing":.*?"rate_type":"[a-z_]+"\}', html):
        try:
            p = json.loads(m.group(0))
        except json.JSONDecodeError:
            continue
        amt = p.get("sticker_price") or p.get("rate")
        pricings.setdefault(str(p.get("pricing_group_id")), []).append(
            {"label": (p.get("name") or "Per person")[:80], "amount": float(amt) if amt is not None else None,
             "note": (p.get("description") or None) and p["description"][:160]}
        )
    cur = re.search(r'"currency":"([A-Z]{3})"', html)
    occurrences = []
    for d, opts in (dates or {}).items():
        if not re.match(r"^\d{4}-\d{2}-\d{2}$", d) or not isinstance(opts, dict):
            continue
        slots = []
        for arr in opts.values():
            for s in arr if isinstance(arr, list) else []:
                if not isinstance(s, list) or len(s) < len(fields):
                    continue
                avail, cap = s[idx["available_seats"]], s[idx["total_capacity"]]
                slots.append({
                    "starts_at": str(s[idx["starts_at"]])[:16], "ends_at": str(s[idx["ends_at"]])[:16],
                    "available": int(avail) if isinstance(avail, (int, float)) and avail != float("inf") else None,
                    "capacity": int(cap) if isinstance(cap, (int, float)) and cap != float("inf") else None,
                    "pricing": pricings.get(str(s[idx["pricing_group_id"]]), []),
                })
        if slots:
            occurrences.append({"date": d, "slots": slots})
    return {"currency": cur.group(1) if cur else "INR", "occurrences": occurrences}


def parse_jsonld_events(html: str, url: str) -> list[dict[str, Any]]:
    """schema.org Event objects on generic organizer pages."""
    soup = BeautifulSoup(html, "lxml")
    out = []
    for item in json_ld(soup):
        t = item.get("@type")
        if not (t == "Event" or (isinstance(t, list) and "Event" in t) or t in ("SportsEvent", "SocialEvent")):
            continue
        start = str(item.get("startDate") or "")
        if not re.match(r"^\d{4}-\d{2}-\d{2}", start):
            continue
        offers = item.get("offers")
        offers = offers[0] if isinstance(offers, list) and offers else offers
        price = cur = avail = None
        if isinstance(offers, dict):
            try:
                price = float(str(offers.get("price")).replace(",", ""))
            except (TypeError, ValueError):
                price = None
            cur = offers.get("priceCurrency")
            avail = str(offers.get("availability") or "")
        loc = item.get("location")
        loc_name = loc.get("name") if isinstance(loc, dict) else (loc if isinstance(loc, str) else None)
        img = item.get("image")
        img = img[0] if isinstance(img, list) and img else img
        out.append({
            "name": str(item.get("name") or "")[:160], "start": start, "end": str(item.get("endDate") or start),
            "price": price, "currency": cur or "INR", "availability": avail,
            "status": str(item.get("eventStatus") or ""), "location_text": loc_name,
            "description": str(item.get("description") or "")[:1800],
            "image_url": img if isinstance(img, str) else None, "url": item.get("url") or url,
        })
    return out
