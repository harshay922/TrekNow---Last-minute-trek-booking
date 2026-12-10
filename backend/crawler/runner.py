"""Crawl pipeline: organizer websites -> parsed tours -> booking calendars -> trek events in Mongo.
Also: organizer discovery (free DuckDuckGo HTML search), expired-event cleanup, alert matching."""

import asyncio
import hashlib
import logging
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import parse_qs, unquote, urlparse

from bs4 import BeautifulSoup

from crawler.parsers import (extract_contacts, is_vacationlabs, parse_jsonld_events, parse_vl_booking,
                             parse_vl_tour, site_links)
from lib.catalog import (OTHER_STATES, OUTDOOR, clean_title_destination, infer_departures, match_destination,
                         normalize_difficulty, region_from_location)
from lib.db import db
from lib.fetch import Fetcher, FetchError
from lib.ist import today_ist

log = logging.getLogger("crawler")

SEED_ORGANIZERS = [
    ("Treks and Trails India", "https://www.treksandtrails.org", "vacationlabs"),
    ("Trekhievers", "https://www.trekhievers.com", "vacationlabs"),
    ("Mischief Treks", "https://www.mischieftreks.com", "vacationlabs"),
    ("Adventure Geek", "https://www.adventuregeek.in", "vacationlabs"),
    ("TrekFit Adventures", "https://www.trekfitadventures.com", "vacationlabs"),
    ("TrekPanda", "https://www.trekpanda.in", "generic"),
    ("Mumbai Travellers", "https://www.mumbaitravellers.in", "generic"),
    ("Travel Trikon", "https://www.traveltrikon.com", "generic"),
]

DISCOVERY_QUERIES = [
    "weekend trek from Mumbai booking Sahyadri",
    "one day trek near Pune organizers upcoming",
    "Nashik trekking group upcoming treks",
    "Kalsubai trek Mumbai pickup booking",
    "Harihar fort trek booking from Mumbai",
    "site:instagram.com Maharashtra weekend trek",
]
SKIP_DOMAINS = re.compile(r"(facebook|youtube|wikipedia|tripadvisor|google|quora|reddit|justdial|thrillophilia|makemytrip|"
                          r"tripoto|holidify|indiahikes|duckduckgo|bing|linkedin|twitter|x\.com|pinterest|medium)\.", re.I)

_lock = asyncio.Lock()


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


async def get_settings() -> dict:
    from models.schemas import Settings
    doc = await db.settings.find_one({"_id": "crawler"}) or {}
    doc.pop("_id", None)
    return Settings(**doc).model_dump()


async def seed_organizers() -> None:
    if await db.organizers.count_documents({}) > 0:
        return
    for name, site, platform in SEED_ORGANIZERS:
        await db.organizers.insert_one({
            "id": str(uuid.uuid4()), "name": name, "website": site, "platform": platform, "active": True,
            "discovered_via": "seed", "verification_status": "auto_extracted", "phones": [], "phone": None,
            "whatsapp": None, "email": None, "instagram_url": None, "instagram_handle": None,
            "booking_url": site, "created_at": now_utc(), "updated_at": now_utc(),
        })


async def log_source(url: str, kind: str, fetch_status: str, extraction_status: str, *, organizer_id=None,
                     http_status=None, error=None, events_found=0) -> None:
    await db.source_logs.update_one({"url": url}, {"$set": {
        "url": url, "kind": kind, "organizer_id": organizer_id, "fetch_status": fetch_status,
        "http_status": http_status, "extraction_status": extraction_status, "error": error,
        "events_found": events_found, "last_fetched_at": now_utc()}}, upsert=True)


def _event_id(org_id: str, tour_url: str, d: str) -> str:
    return hashlib.sha1(f"{org_id}|{tour_url}|{d}".encode()).hexdigest()[:20]


def _fmt(d: str) -> str:
    return datetime.strptime(d, "%Y-%m-%d").strftime("%a %d %b %Y")


def _status(slots: list[dict], d: str) -> tuple[str, str, Optional[int]]:
    known = [s for s in slots if s["available"] is not None and s["capacity"] is not None]
    if not known or len(known) < len(slots):
        # Any option without published seat counts means we cannot claim sold out / seat numbers for the whole event.
        if known and max(s["available"] for s in known) > 0:
            mx = max(s["available"] for s in known)
            return ("limited" if mx <= 5 else "available"), f"Organizer's booking calendar shows {mx} seat(s) left on at least one option for {_fmt(d)}.", mx
        return "contact_to_confirm", f"Departure on {_fmt(d)} is on the organizer's booking calendar, but seat counts are not published.", None
    max_av = max(s["available"] for s in known)
    if max_av <= 0 and any((s["capacity"] or 0) > 0 for s in known):
        return "sold_out", f"Organizer's booking calendar shows 0 seats left for every option on {_fmt(d)}.", 0
    if 0 < max_av <= 5:
        return "limited", f"Only {max_av} seat(s) left on the organizer's live booking calendar for {_fmt(d)}.", max_av
    if max_av > 5:
        return "available", f"Organizer's live booking calendar shows open seats ({max_av} left) for {_fmt(d)}.", max_av
    return "contact_to_confirm", f"Departure on {_fmt(d)} is listed, but the booking calendar does not confirm seats.", None


def _classify(tour: dict) -> Optional[dict]:
    """Return destination/region/category if this tour is an outdoor trip in Maharashtra, else None."""
    name, loc = tour["name"], tour.get("location_text") or ""
    hit = match_destination(name) or match_destination(loc)
    in_mh = "maharashtra" in loc.lower() or hit is not None or "sahyadri" in name.lower()
    if not in_mh or OTHER_STATES.search(f"{name} {loc}"):
        return None
    if not (OUTDOOR.search(name) or hit):
        return None
    if re.search(r"cycling|sailing|yacht|temple tour|jyotirlinga|darshan|cruise", name, re.I) and not re.search(r"trek", name, re.I):
        return None
    dest, region = hit if hit else (clean_title_destination(name), region_from_location(f"{loc} {name}"))
    low = name.lower()
    category = "camping" if "camp" in low and "trek" not in low else "waterfall" if "waterfall" in low else "trek"
    return {"destination": dest, "region": region, "category": category}


def _common_fields(org: dict, tour_url: str, tour: dict, cls: dict, option_text: str, now: datetime) -> dict:
    cities, pickups = infer_departures(tour["name"], option_text, tour["description"] or "")
    inc = " ".join(tour["inclusions"]).lower()
    transport = None
    if re.search(r"without transport|own vehicle|self travel|base to base|base village to base", option_text, re.I) and \
            re.search(r"with transport|bus|train|jeep|tempo|by local|pickup|from (mumbai|pune|thane|kasara)", option_text, re.I):
        transport = "Optional"
    elif re.search(r"\b(bus|train|transport|vehicle|tempo|jeep|travel from|pick ?up|traveller|cab)\b", inc):
        transport = "Included"
    meals = True if re.search(r"\b(breakfast|lunch|dinner|meals?|snacks?)\b", inc) else None
    return {
        "organizer_id": org["id"], "organizer_name": org["name"], "name": tour["name"][:160],
        **cls, "departure_cities": cities, "pickup_locations": pickups, "duration": tour.get("duration"),
        "difficulty": normalize_difficulty(tour.get("full_text", "")), "description": tour.get("description"),
        "image_url": tour.get("image_url"), "images": tour.get("images", []), "inclusions": tour["inclusions"],
        "exclusions": tour["exclusions"], "notes": tour["notes"], "meals_included": meals, "transport": transport,
        "location_text": tour.get("location_text"), "source_url": tour_url, "source_type": "organizer_website",
        "tour_url": tour_url, "last_checked_at": now, "flagged": False,
    }


def build_vl_events(org: dict, tour_url: str, tour: dict, booking: Optional[dict], today: date, horizon: int) -> list[dict]:
    cls = _classify(tour)
    if not cls:
        return []
    now = now_utc()
    limit = today + timedelta(days=horizon)
    booking_url = f"{urlparse(tour_url).scheme}://{urlparse(tour_url).netloc}/itineraries/bookings/new?trip_key={tour['trip_key']}" if tour.get("trip_key") else tour_url
    cancelled = bool(re.search(r"\bcancel+ed\b", tour["name"], re.I))
    events = []
    if booking is not None:
        occs = [o for o in booking["occurrences"] if today.isoformat() <= o["date"] <= limit.isoformat()]
        for occ in occs:
            slots = occ["slots"]
            opts: dict[tuple, dict] = {}
            for s in slots:
                for p in s["pricing"]:
                    opts[(p["label"], p["note"], p["amount"])] = p
            price_options = sorted(opts.values(), key=lambda p: p["amount"] or 0)
            adult = [p for p in price_options if not re.search(r"\b(kid|kids|child|children|infant|below \d+ ?y)", f"{p['label']} {p['note'] or ''}", re.I)]
            amounts = [p["amount"] for p in (adult or price_options) if p["amount"] and p["amount"] > 0]
            option_text = " ".join(f"{p['label']} {p['note'] or ''}" for p in price_options)
            status, evidence, seats = _status(slots, occ["date"])
            if cancelled:
                status, evidence = "cancelled", "Organizer marked this trip as cancelled on its page."
            dep = min(s["starts_at"] for s in slots)
            ret = max(s["ends_at"] for s in slots)
            conflicts = []
            price = min(amounts) if amounts else None
            if booking["currency"] != "INR" and price is not None:
                conflicts.append(f"Price listed in {booking['currency']} — confirm the INR amount with the organizer.")
                price = None
            if price and tour.get("offer_price") and abs(tour["offer_price"] - price) / price > 0.15:
                conflicts.append(f"Tour page lists ₹{tour['offer_price']:,.0f} but the booking calendar starts at ₹{price:,.0f}.")
            end_date = ret[:10] if ret[:10] >= occ["date"] else occ["date"]
            doc = _common_fields(org, tour_url, tour, cls, option_text, now)
            doc.update({
                "id": _event_id(org["id"], tour_url, occ["date"]), "start_date": occ["date"], "end_date": end_date,
                "departure_datetime": dep, "return_datetime": ret,
                "overnight": end_date > occ["date"] or int(dep[11:13] or 0) >= 18 or "night" in tour["name"].lower(),
                "price": price, "currency": "INR", "price_options": price_options, "availability_status": status,
                "availability_evidence": evidence, "availability_source": "booking_calendar", "seats_left": seats,
                "booking_url": booking_url, "confidence": "high" if price else "medium",
                "recurring": len(booking["occurrences"]) >= 3, "conflicts": conflicts, "trip_key": tour.get("trip_key"),
            })
            events.append(doc)
    elif tour.get("listing_dates"):
        # Booking calendar unavailable: fall back to dates printed on the tour page; seats unverified.
        # Only dates whose year is printed on the page are used; we never guess a year.
        for dd, mon, yr in re.findall(r"\b(\d{1,2})(?:st|nd|rd|th)?\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*,?\s+(20\d\d)\b", tour["listing_dates"]):
            try:
                d = datetime.strptime(f"{dd} {mon} {yr}", "%d %b %Y").date()
            except ValueError:
                continue
            if not (today <= d <= limit):
                continue
            ds = d.isoformat()
            doc = _common_fields(org, tour_url, tour, cls, "", now)
            doc.update({
                "id": _event_id(org["id"], tour_url, ds), "start_date": ds, "end_date": ds, "departure_datetime": None,
                "return_datetime": None, "overnight": "night" in tour["name"].lower(), "price": tour.get("offer_price"),
                "currency": "INR", "price_options": [], "availability_status": "cancelled" if cancelled else "contact_to_confirm",
                "availability_evidence": "Date printed on the organizer's tour page; the booking calendar could not be read, so seats are unverified.",
                "availability_source": "listing", "seats_left": None, "booking_url": booking_url, "confidence": "low",
                "recurring": True, "conflicts": [], "trip_key": tour.get("trip_key"),
            })
            events.append(doc)
    return events


ADMIN_REMOVAL_REASONS = {"removed by admin", "duplicate", "organizer removed by admin"}


async def upsert_events(events: list[dict]) -> tuple[int, set[str]]:
    if not events:
        return 0, set()
    ids = [e["id"] for e in events]
    existing = {d["id"]: d async for d in db.events.find({"id": {"$in": ids}}, {"_id": 0, "id": 1, "availability_status": 1, "locked_fields": 1, "removed_at": 1, "removed_reason": 1})}
    now = now_utc()
    for e in events:
        prev = existing.get(e["id"])
        doc = dict(e)
        if prev:
            for f in prev.get("locked_fields") or []:
                doc.pop(f, None)
            if prev.get("availability_status") != doc.get("availability_status") and "availability_status" in doc:
                doc["prev_status"] = prev.get("availability_status")
                doc["status_changed_at"] = now
        # Admin removals and dedupes are final; only crawler-driven removals may be revived.
        if prev and prev.get("removed_at") and prev.get("removed_reason") in ADMIN_REMOVAL_REASONS:
            continue
        doc["removed_at"] = None
        doc["removed_reason"] = None
        await db.events.update_one({"id": e["id"]}, {"$set": doc, "$setOnInsert": {"first_seen_at": now}}, upsert=True)
    return len(events), set(ids)


async def crawl_tour(org: dict, tour_url: str, fetcher: Fetcher, settings: dict, today: date) -> dict:
    res = {"events": 0, "removed": 0, "error": None, "pages": 0}
    try:
        status, html, _ = await fetcher.get(tour_url)
        res["pages"] += 1
    except FetchError as exc:
        await log_source(tour_url, "tour_page", "error", "skipped", organizer_id=org["id"], error=str(exc))
        res["error"] = str(exc)
        return res
    if status != 200:
        await log_source(tour_url, "tour_page", "error", "skipped", organizer_id=org["id"], http_status=status, error=f"HTTP {status}")
        res["error"] = f"HTTP {status}"
        return res
    try:
        tour = parse_vl_tour(html, tour_url)
    except Exception as exc:  # parser must never take down the crawl
        await log_source(tour_url, "tour_page", "ok", "failed", organizer_id=org["id"], http_status=200, error=f"parse error: {exc}"[:300])
        res["error"] = "parse error"
        return res
    if not tour["name"] or not _classify(tour):
        await log_source(tour_url, "tour_page", "ok", "not_relevant", organizer_id=org["id"], http_status=200,
                         error="Not an outdoor trip in Maharashtra" if tour["name"] else "No trip name found")
        return res
    booking = None
    booking_ok = False
    if tour.get("trip_key"):
        burl = f"{urlparse(tour_url).scheme}://{urlparse(tour_url).netloc}/itineraries/bookings/new?lang=en&trip_key={tour['trip_key']}"
        try:
            bstatus, bhtml, _ = await fetcher.get(burl)
            res["pages"] += 1
            if bstatus == 200:
                booking = parse_vl_booking(bhtml)
                booking_ok = booking is not None
                await log_source(burl, "booking_calendar", "ok", "ok" if booking_ok else "failed", organizer_id=org["id"],
                                 http_status=200, error=None if booking_ok else "Booking calendar data not found",
                                 events_found=len(booking["occurrences"]) if booking else 0)
            else:
                await log_source(burl, "booking_calendar", "error", "skipped", organizer_id=org["id"], http_status=bstatus, error=f"HTTP {bstatus}")
        except FetchError as exc:
            await log_source(burl, "booking_calendar", "error", "skipped", organizer_id=org["id"], error=str(exc))
    events = build_vl_events(org, tour_url, tour, booking, today, settings["horizon_days"])
    n, ids = await upsert_events(events)
    res["events"] = n
    if booking_ok:  # calendar is authoritative: drop dates that vanished from it
        r = await db.events.update_many(
            {"source_url": tour_url, "organizer_id": org["id"], "id": {"$nin": list(ids)}, "admin_created": {"$ne": True}, "removed_at": None},
            {"$set": {"removed_at": now_utc(), "removed_reason": "no longer on organizer's booking calendar"}})
        res["removed"] = r.modified_count
    await log_source(tour_url, "tour_page", "ok", "ok" if n else "no_upcoming_dates", organizer_id=org["id"], http_status=200, events_found=n)
    return res


async def crawl_organizer(org: dict, fetcher: Fetcher, settings: dict, run: dict) -> None:
    site = org.get("website")
    today = today_ist()
    if not site:
        return
    try:
        status, html, final = await fetcher.get(site)
        run["pages_fetched"] += 1
    except FetchError as exc:
        await log_source(site, "organizer_home", "error", "skipped", organizer_id=org["id"], error=str(exc))
        await db.organizers.update_one({"id": org["id"]}, {"$set": {"last_crawled_at": now_utc(), "last_crawl_status": f"unreachable: {exc}"[:200]}})
        run["errors"] += 1
        return
    if status != 200:
        await log_source(site, "organizer_home", "error", "skipped", organizer_id=org["id"], http_status=status, error=f"HTTP {status}")
        await db.organizers.update_one({"id": org["id"]}, {"$set": {"last_crawled_at": now_utc(), "last_crawl_status": f"HTTP {status}"}})
        run["errors"] += 1
        return
    contacts = extract_contacts(html, final)
    upd: dict[str, Any] = {"last_crawled_at": now_utc(), "updated_at": now_utc(), "contact_source_url": final}
    if org.get("verification_status") != "verified":  # never overwrite admin-verified contacts
        upd.update({"phones": contacts["phones"], "phone": contacts["phones"][0] if contacts["phones"] else org.get("phone"),
                    "email": contacts["email"] or org.get("email"), "whatsapp": contacts["whatsapp"] or org.get("whatsapp"),
                    "instagram_handle": contacts["instagram_handle"] or org.get("instagram_handle"),
                    "instagram_url": contacts["instagram_url"] or org.get("instagram_url"),
                    "logo_url": contacts["logo_url"] or org.get("logo_url"), "address": contacts["address"] or org.get("address")})
    platform = "vacationlabs" if is_vacationlabs(html) else org.get("platform", "generic")
    upd["platform"] = platform
    total = 0
    if platform == "vacationlabs":
        tours, colls = site_links(html, final)
        for c in sorted(colls)[:8]:
            try:
                cs, chtml, cfinal = await fetcher.get(c)
                run["pages_fetched"] += 1
                if cs == 200:
                    t2, _ = site_links(chtml, cfinal)
                    tours |= t2
            except FetchError:
                continue
        tours = [t for t in sorted(tours) if not OTHER_STATES.search(t.rsplit("/", 1)[-1].replace("-", " "))]
        tours = tours[: settings["max_tours_per_organizer"]]
        sem = asyncio.Semaphore(settings["max_concurrency"])

        async def one(t):
            async with sem:
                return await crawl_tour(org, t, fetcher, settings, today)
        results = await asyncio.gather(*(one(t) for t in tours))
        for r in results:
            total += r["events"]
            run["events_removed"] += r["removed"]
            run["pages_fetched"] += r["pages"]
            run["errors"] += 1 if r["error"] else 0
        await log_source(final, "organizer_home", "ok", "ok", organizer_id=org["id"], http_status=200, events_found=total)
        upd["last_crawl_status"] = f"ok: {len(tours)} trip pages checked, {total} upcoming departures"
    else:
        evs = parse_jsonld_events(html, final)
        docs = []
        for ev in evs:
            d = ev["start"][:10]
            if d < today.isoformat():
                continue
            tour = {"name": ev["name"], "location_text": ev["location_text"] or "", "description": ev["description"],
                    "inclusions": [], "exclusions": [], "notes": [], "image_url": ev["image_url"], "images": [],
                    "duration": None, "full_text": ev["description"]}
            cls = _classify(tour)
            if not cls:
                continue
            av = ev["availability"].lower()
            st = "cancelled" if "cancel" in ev["status"].lower() else "sold_out" if "soldout" in av else \
                "limited" if "limited" in av else "available" if "instock" in av else "contact_to_confirm"
            doc = _common_fields(org, ev["url"], tour, cls, "", now_utc())
            doc.update({"id": _event_id(org["id"], ev["url"], d), "start_date": d, "end_date": max(ev["end"][:10], d),
                        "departure_datetime": ev["start"][:16] if len(ev["start"]) > 10 else None, "return_datetime": None,
                        "overnight": ev["end"][:10] > d, "price": ev["price"] if ev["currency"] == "INR" else None,
                        "currency": "INR", "price_options": [], "availability_status": st,
                        "availability_evidence": f"schema.org event data on the organizer's page states: {ev['availability'] or 'no availability given'}."
                        if st != "contact_to_confirm" else "Event listed on organizer's page; seats not published.",
                        "availability_source": "structured_data", "seats_left": None, "booking_url": ev["url"],
                        "confidence": "medium", "recurring": False, "conflicts": []})
            docs.append(doc)
        total, _ = await upsert_events(docs)
        await log_source(final, "organizer_home", "ok", "ok" if total else "no_structured_events", organizer_id=org["id"],
                         http_status=200, events_found=total,
                         error=None if total else "No machine-readable event data (site renders events with JavaScript or images).")
        upd["last_crawl_status"] = f"ok: {total} events from structured data" if total else "reachable, but no machine-readable events found"
    await db.organizers.update_one({"id": org["id"]}, {"$set": upd})
    run["events_upserted"] += total


async def discover(fetcher: Fetcher, run: dict) -> None:
    known = {urlparse(o["website"]).netloc.lower().removeprefix("www.") async for o in db.organizers.find({}, {"website": 1}) if o.get("website")}
    for q in DISCOVERY_QUERIES:
        run["discovery_queries"] += 1
        url = "https://html.duckduckgo.com/html/"
        try:
            status, html, _ = await fetcher.get(url, data={"q": q})
        except FetchError as exc:
            await log_source(f"{url}?q={q}", "discovery_search", "error", "skipped", error=str(exc))
            continue
        soup = BeautifulSoup(html, "lxml")
        links = soup.select("a.result__a")
        if status != 200 or not links:
            await log_source(f"{url}?q={q}", "discovery_search", "error", "failed", http_status=status,
                             error=f"DuckDuckGo returned HTTP {status} with no results (automated queries are often blocked).")
            run["notes"].append(f"Discovery search blocked/empty for '{q}' (HTTP {status})")
            await asyncio.sleep(1.0)
            continue
        found = 0
        for a in links[:10]:
            href = a.get("href", "")
            if "uddg=" in href:
                href = unquote(parse_qs(urlparse(href).query).get("uddg", [""])[0])
            if not href.startswith("http"):
                continue
            dom = urlparse(href).netloc.lower().removeprefix("www.")
            kind = "instagram" if "instagram.com" in dom else "website"
            if kind == "website" and (dom in known or SKIP_DOMAINS.search(dom)):
                continue
            key = href if kind == "instagram" else dom
            if await db.candidates.find_one({"key": key}):
                continue
            note = "Instagram content needs login to read; profile/post link kept for admin review." if kind == "instagram" else None
            status_c = "pending"
            if kind == "website":
                try:
                    hs, hh, hf = await fetcher.get(f"https://{dom}")
                    if hs == 200 and is_vacationlabs(hh):
                        await db.organizers.insert_one({
                            "id": str(uuid.uuid4()), "name": (a.get_text(" ", strip=True) or dom)[:80].split("|")[0].strip(),
                            "website": f"https://{dom}", "platform": "vacationlabs", "active": True, "discovered_via": "search",
                            "verification_status": "unverified", "phones": [], "booking_url": f"https://{dom}",
                            "created_at": now_utc(), "updated_at": now_utc()})
                        known.add(dom)
                        status_c, note = "added", "Auto-added: supported booking platform detected."
                    elif hs == 200 and parse_jsonld_events(hh, hf):
                        note = "Structured event data detected — review and add as organizer."
                    else:
                        note = "No machine-readable event data detected."
                except FetchError as exc:
                    note = f"Unreachable: {exc}"[:200]
            await db.candidates.insert_one({"id": str(uuid.uuid4()), "key": key, "url": href, "domain": dom, "kind": kind,
                                            "title": a.get_text(" ", strip=True)[:160], "query": q, "status": status_c,
                                            "note": note, "created_at": now_utc()})
            found += 1
        await log_source(f"{url}?q={q}", "discovery_search", "ok", "ok", http_status=status, events_found=found)
        await asyncio.sleep(1.0)


async def remove_expired() -> int:
    """Soft-remove past departures so they never show as upcoming."""
    r = await db.events.update_many({"start_date": {"$lt": today_ist().isoformat()}, "removed_at": None},
                                    {"$set": {"removed_at": now_utc(), "removed_reason": "expired"}})
    return r.modified_count


def _alert_match(ev: dict, c: dict) -> bool:
    if c.get("weekday") is not None:
        if datetime.strptime(ev["start_date"], "%Y-%m-%d").weekday() != c["weekday"] and \
                datetime.strptime(ev["end_date"], "%Y-%m-%d").weekday() != c["weekday"]:
            return False
    return True


async def process_alerts() -> int:
    created = 0
    today = today_ist().isoformat()
    async for a in db.alerts.find({"active": True}):
        c = a["criteria"]
        since = a.get("last_checked_at") or a["created_at"]
        q: dict[str, Any] = {"start_date": {"$gte": c.get("date_from") or today}, "removed_at": None}
        if c.get("date_to"):
            q["start_date"]["$lte"] = c["date_to"]
        if c.get("destination"):
            rx = re.escape(c["destination"].strip())
            q["$or"] = [{"destination": {"$regex": rx, "$options": "i"}}, {"name": {"$regex": rx, "$options": "i"}}]
        if c.get("city"):
            q["departure_cities"] = c["city"]
        if c.get("max_price"):
            q["price"] = {"$lte": c["max_price"]}
        if c.get("kind") == "becomes_available":
            q.update({"availability_status": {"$in": ["available", "limited"]}, "prev_status": "sold_out", "status_changed_at": {"$gt": since}})
        else:
            q["first_seen_at"] = {"$gt": since}
        n = 0
        async for ev in db.events.find(q, {"_id": 0}).limit(25):
            if not _alert_match(ev, c):
                continue
            title = "Seats opened up" if c.get("kind") == "becomes_available" else "New trek discovered"
            body = f"{ev['name']} by {ev['organizer_name']} on {_fmt(ev['start_date'])}" + (f" — ₹{ev['price']:,.0f}" if ev.get("price") else "")
            res = await db.notifications.update_one(
                {"alert_id": a["id"], "event_id": ev["id"]},
                {"$setOnInsert": {"id": str(uuid.uuid4()), "user_id": a["user_id"], "alert_id": a["id"], "event_id": ev["id"],
                                  "title": title, "body": body, "read": False, "created_at": now_utc()}}, upsert=True)
            if res.upserted_id:
                n += 1
        await db.alerts.update_one({"id": a["id"]}, {"$set": {"last_checked_at": now_utc()}, "$inc": {"matches_count": n}})
        created += n
    return created


async def run_crawl(trigger: str, with_discovery: bool = True) -> Optional[str]:
    if _lock.locked():
        return None
    async with _lock:
        settings = await get_settings()
        run = {"id": str(uuid.uuid4()), "trigger": trigger, "status": "running", "started_at": now_utc(), "finished_at": None,
               "organizers": 0, "pages_fetched": 0, "events_upserted": 0, "events_removed": 0, "errors": 0,
               "requests_made": 0, "discovery_queries": 0, "notes": []}
        await db.crawl_runs.insert_one(dict(run))
        fetcher = Fetcher(timeout=settings["fetch_timeout_s"])
        try:
            if with_discovery and settings["discovery_enabled"] and settings["discovery_provider"] == "duckduckgo":
                try:
                    await discover(fetcher, run)
                except Exception as exc:
                    run["notes"].append(f"Discovery failed: {exc}"[:200])
            orgs = await db.organizers.find({"active": True}, {"_id": 0}).to_list(500)
            run["organizers"] = len(orgs)
            osem = asyncio.Semaphore(2)

            async def one(o):
                async with osem:
                    try:
                        await crawl_organizer(o, fetcher, settings, run)
                    except Exception as exc:
                        log.exception("organizer crawl failed")
                        run["errors"] += 1
                        run["notes"].append(f"{o['name']}: {exc}"[:200])
            await asyncio.gather(*(one(o) for o in orgs))
            run["events_removed"] += await remove_expired()
            n = await process_alerts()
            run["notes"].append(f"{n} alert notification(s) created")
            run["status"] = "completed" if run["events_upserted"] else "completed_no_events"
        except Exception as exc:
            log.exception("crawl failed")
            run["status"] = "failed"
            run["notes"].append(str(exc)[:200])
        finally:
            run["requests_made"] = fetcher.requests_made
            run["finished_at"] = now_utc()
            await fetcher.close()
            await db.crawl_runs.update_one({"id": run["id"]}, {"$set": run})
        return run["id"]


async def refresh_event(ev: dict) -> tuple[bool, str]:
    """Re-check one trip's booking calendar now (used by 'Refresh Availability')."""
    org = await db.organizers.find_one({"id": ev["organizer_id"]}, {"_id": 0})
    if not org or not ev.get("tour_url"):
        return False, "This listing has no refreshable source page."
    settings = await get_settings()
    fetcher = Fetcher(timeout=settings["fetch_timeout_s"], retries=1)
    try:
        r = await crawl_tour(org, ev["tour_url"], fetcher, settings, today_ist())
    finally:
        await fetcher.close()
    if r["error"]:
        return False, f"Could not reach the organizer's page right now ({r['error']}). Showing the last checked data."
    return True, "Availability re-checked from the organizer's booking calendar."
