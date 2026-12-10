"""Public, no-login endpoints: meta, home, search, details, organizers, finder, reports."""

import asyncio
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from crawler.runner import refresh_event
from lib.catalog import CITIES, CITY_COORDS, DESTINATIONS, DIFFICULTIES, MUMBAI_METRO, REGIONS, destination_by_name, haversine_km
from lib.db import db
from lib.ist import presets, today_ist
from lib.nlp import parse_query
from lib.ratelimit import limiter
from lib.roles import optional_user
from models.schemas import (Chip, DataStatus, DatePreset, DestinationInfo, FinderFilters, HomeResponse, HomeSection,
                            MessageResponse, MetaResponse, Organizer, OrganizerContact, OrganizerDetail, OrganizerLite,
                            ParseRequest, ParseResponse, RefreshResponse, ReportCreate, SearchResponse, TrekDetailResponse,
                            TrekEvent)

router = APIRouter()
STATUS_RANK = {"available": 30, "limited": 25, "contact_to_confirm": 12, "sold_out": 2, "cancelled": 0}
ANYWHERE = re.compile(r"^(any|anywhere|surprise)", re.I)


async def org_map() -> dict[str, dict]:
    return {o["id"]: o async for o in db.organizers.find({}, {"_id": 0})}


def to_event(doc: dict, orgs: dict[str, dict]) -> TrekEvent:
    o = orgs.get(doc["organizer_id"])
    return TrekEvent(**{k: v for k, v in doc.items() if k != "organizer"}, organizer=OrganizerContact(**o) if o else None)


async def data_status() -> DataStatus:
    run = await db.crawl_runs.find_one({"status": {"$ne": "running"}}, {"_id": 0}, sort=[("started_at", -1)])
    return DataStatus(
        last_crawl_at=run["finished_at"] if run else None, last_crawl_status=run["status"] if run else None,
        events_total=await db.events.count_documents({"removed_at": None, "start_date": {"$gte": today_ist().isoformat()}}),
        organizers_total=await db.organizers.count_documents({"active": True}),
    )


def visible(today: str) -> dict:
    return {"removed_at": None, "start_date": {"$gte": today}}


class SearchParams:
    def __init__(
        self, date_from: Optional[str] = Query(None, pattern=r"^\d{4}-\d{2}-\d{2}$"),
        date_to: Optional[str] = Query(None, pattern=r"^\d{4}-\d{2}-\d{2}$"), flexible_dates: bool = False,
        city: Optional[str] = Query(None, max_length=40), destination: Optional[str] = Query(None, max_length=80),
        region: Optional[str] = Query(None, max_length=60), min_price: Optional[int] = Query(None, ge=0),
        max_price: Optional[int] = Query(None, ge=0), difficulty: Optional[str] = Query(None, max_length=120),
        organizer_id: Optional[str] = Query(None, max_length=64), availability: Optional[str] = Query(None, max_length=120),
        overnight: Optional[bool] = None, one_day: Optional[bool] = None, transport: Optional[bool] = None,
        meals: Optional[bool] = None, beginner: Optional[bool] = None, verified: Optional[bool] = None,
        travellers: Optional[int] = Query(None, ge=1, le=60), q: Optional[str] = Query(None, max_length=100),
        sort: str = Query("best", pattern=r"^(best|price_asc|price_desc|earliest|recent|availability)$"),
        page: int = Query(1, ge=1, le=500), page_size: int = Query(12, ge=1, le=60), alternatives: bool = True,
        query_text: Optional[str] = Query(None, max_length=500),
    ):
        self.__dict__.update({k: v for k, v in locals().items() if k != "self"})


def build_query(p: SearchParams, today: str, *, skip_destination: bool = False) -> dict:
    q = visible(today)
    ands: list[dict] = []
    if p.date_from or p.date_to:
        df = max(p.date_from or today, today)
        dt = max(p.date_to or df, df)
        if p.flexible_dates:
            df = max((datetime.strptime(df, "%Y-%m-%d") - timedelta(days=1)).strftime("%Y-%m-%d"), today)
            dt = (datetime.strptime(dt, "%Y-%m-%d") + timedelta(days=1)).strftime("%Y-%m-%d")
        q["start_date"] = {"$gte": max(today, (datetime.strptime(df, "%Y-%m-%d") - timedelta(days=1)).strftime("%Y-%m-%d")), "$lte": dt}
        q["end_date"] = {"$gte": df}  # overlap: overnight trips departing the night before still count
    if p.destination and not ANYWHERE.match(p.destination) and not skip_destination:
        d = destination_by_name(p.destination)
        terms = [d[0], *[a.strip() for a in d[1]]] if d else [p.destination.strip()]
        rx = "|".join(re.escape(x) for x in terms if x)
        ands.append({"$or": [{"destination": {"$regex": rx, "$options": "i"}}, {"name": {"$regex": rx, "$options": "i"}}]})
    if p.region:
        q["region"] = p.region
    if p.min_price is not None or p.max_price is not None:
        pr: dict = {}
        if p.min_price is not None:
            pr["$gte"] = p.min_price
        if p.max_price is not None:
            pr["$lte"] = p.max_price
        q["price"] = pr
    diffs = [d for d in (p.difficulty or "").split(",") if d in DIFFICULTIES]
    if p.beginner:
        diffs = list({*diffs, "Beginner", "Easy"})
    if diffs:
        q["difficulty"] = {"$in": diffs}
    if p.organizer_id:
        q["organizer_id"] = p.organizer_id
    av = [a for a in (p.availability or "").split(",") if a in STATUS_RANK]
    if av:
        q["availability_status"] = {"$in": av}
    if p.overnight:
        q["overnight"] = True
    elif p.one_day:
        q["overnight"] = False
    if p.transport:
        q["transport"] = {"$in": ["Included", "Optional"]}
    if p.meals:
        q["meals_included"] = True
    if p.verified:
        q["confidence"] = "high"
    if p.q:
        rx = re.escape(p.q.strip())
        ands.append({"$or": [{"name": {"$regex": rx, "$options": "i"}}, {"destination": {"$regex": rx, "$options": "i"}},
                             {"organizer_name": {"$regex": rx, "$options": "i"}}, {"region": {"$regex": rx, "$options": "i"}}]})
    if p.city and p.city in CITIES:
        group = list(MUMBAI_METRO) if p.city in MUMBAI_METRO else [p.city]
        ands.append({"$or": [{"departure_cities": {"$in": group}}, {"departure_cities": {"$size": 0}}]})
    if p.travellers:
        ands.append({"$or": [{"seats_left": None}, {"seats_left": {"$gte": p.travellers}}, {"availability_status": "sold_out"}]})
    if ands:
        q["$and"] = ands
    return q


def score(e: dict, p: SearchParams, orgs: dict, today: str) -> float:
    s = STATUS_RANK.get(e["availability_status"], 0)
    cities = e.get("departure_cities") or []
    if p.city in cities:
        s += 10
    elif p.city in MUMBAI_METRO and MUMBAI_METRO & set(cities):
        s += 6
    elif not cities:
        s += 1
    s += 5 if e.get("confidence") == "high" else 0
    o = orgs.get(e["organizer_id"], {})
    s += 3 if (o.get("phone") or o.get("whatsapp") or o.get("email")) else 0
    s -= 3 if e.get("conflicts") else 0
    s -= (datetime.strptime(e["start_date"], "%Y-%m-%d") - datetime.strptime(today, "%Y-%m-%d")).days * 0.15
    return s


def sort_events(docs: list[dict], p: SearchParams, orgs: dict, today: str) -> list[dict]:
    key = {
        "price_asc": lambda e: (e.get("price") is None, e.get("price") or 0),
        "price_desc": lambda e: (e.get("price") is None, -(e.get("price") or 0)),
        "earliest": lambda e: (e.get("departure_datetime") or e["start_date"] + "T99"),
        "recent": lambda e: -(e.get("last_checked_at") or datetime(2000, 1, 1)).timestamp(),
        "availability": lambda e: (-STATUS_RANK.get(e["availability_status"], 0), e["start_date"]),
    }.get(p.sort, lambda e: -score(e, p, orgs, today))
    return sorted(docs, key=key)


def region_of(dest: Optional[str]) -> Optional[str]:
    d = destination_by_name(dest) if dest else None
    return d[2] if d else None


async def find_alternatives(p: SearchParams, today: str, orgs: dict, base_docs: list[dict]) -> list[dict]:
    q = build_query(p, today, skip_destination=True)
    d = destination_by_name(p.destination or "")
    terms = [d[0], *d[1]] if d else [p.destination or ""]
    rx = "|".join(re.escape(x.strip()) for x in terms if x.strip())
    q.setdefault("$and", []).append({"destination": {"$not": {"$regex": rx, "$options": "i"}}, "name": {"$not": {"$regex": rx, "$options": "i"}}})
    q["availability_status"] = {"$in": ["available", "limited", "contact_to_confirm"]}
    docs = await db.events.find(q, {"_id": 0}).to_list(2000)
    target_region = d[2] if d else None
    ref_price = next((x["price"] for x in base_docs if x.get("price")), None) or p.max_price
    ref_diff = next((x["difficulty"] for x in base_docs if x.get("difficulty")), None)

    def alt_score(e):
        s = {"available": 8, "limited": 7, "contact_to_confirm": 2}.get(e["availability_status"], 0)
        if p.city and p.city in (e.get("departure_cities") or []):
            s += 4
        if ref_price and e.get("price"):
            s += max(0, 4 - abs(e["price"] - ref_price) / max(ref_price, 1) * 8)
        if ref_diff and e.get("difficulty") == ref_diff:
            s += 3
        if target_region and e["region"] in REGIONS:
            s += max(0, 6 - haversine_km(REGIONS[target_region], REGIONS[e["region"]]) / 25)
        o = orgs.get(e["organizer_id"], {})
        s += 2 if (o.get("phone") or o.get("whatsapp")) else 0
        return s
    seen, out = set(), []
    for e in sorted(docs, key=alt_score, reverse=True):
        k = e.get("source_url")
        if k in seen:
            continue
        seen.add(k)
        out.append(e)
        if len(out) >= 9:
            break
    return out


@router.get("/meta", response_model=MetaResponse)
async def meta():
    orgs = await db.organizers.find({"active": True}, {"_id": 0, "id": 1, "name": 1}).sort("name", 1).to_list(500)
    return MetaResponse(
        today=today_ist().isoformat(), timezone="Asia/Kolkata", presets=[DatePreset(**x) for x in presets()],
        cities=CITIES, destinations=[DestinationInfo(name=n, region=r) for n, _a, r in DESTINATIONS],
        regions=[r for r in REGIONS if r != "Maharashtra"] + ["Maharashtra"], difficulties=DIFFICULTIES,
        organizers=[OrganizerLite(**o) for o in orgs],
    )


@router.get("/status", response_model=DataStatus)
async def status():
    return await data_status()


@router.get("/treks", response_model=SearchResponse)
async def search_treks(request: Request, p: SearchParams = Depends()):
    today = today_ist().isoformat()
    orgs = await org_map()
    docs = await db.events.find(build_query(p, today), {"_id": 0}).to_list(3000)
    docs = sort_events(docs, p, orgs, today)
    total = len(docs)
    pages = max(1, -(-total // p.page_size))
    items = docs[(p.page - 1) * p.page_size: p.page * p.page_size]
    alts: list[dict] = []
    reason = None
    has_dest = bool(p.destination and not ANYWHERE.match(p.destination))
    if p.alternatives and has_dest and not any(d["availability_status"] in ("available", "limited") for d in docs):
        alts = await find_alternatives(p, today, orgs, docs)
        reason = ("No upcoming departures found for this destination on your dates." if not docs
                  else "Every departure found for this destination is sold out or unconfirmed.")
    user = optional_user(request)
    if p.page == 1:
        await db.search_history.insert_one({
            "id": str(uuid.uuid4()), "user_id": user["user_id"] if user else None, "query": p.query_text,
            "filters": {k: v for k, v in p.__dict__.items() if v not in (None, False, "", "best") and k not in ("page", "page_size", "alternatives", "query_text")},
            "results_count": total, "destination": p.destination if has_dest else None, "created_at": datetime.now(timezone.utc)})
    return SearchResponse(items=[to_event(d, orgs) for d in items], total=total, page=p.page, pages=pages,
                          alternatives=[to_event(d, orgs) for d in alts], alternatives_triggered=bool(reason),
                          alternatives_reason=reason, data_status=await data_status())


@router.get("/treks/by-ids", response_model=list[TrekEvent])
async def treks_by_ids(ids: str = Query(..., max_length=1000)):
    id_list = [i for i in ids.split(",") if re.match(r"^[A-Za-z0-9\-]{6,64}$", i)][:6]
    orgs = await org_map()
    docs = {d["id"]: d async for d in db.events.find({"id": {"$in": id_list}, "removed_at": None}, {"_id": 0})}
    return [to_event(docs[i], orgs) for i in id_list if i in docs]


def _one_per_tour(docs: list[dict], n: int) -> list[dict]:
    seen, out = set(), []
    for d in docs:
        if d.get("source_url") in seen:
            continue
        seen.add(d.get("source_url"))
        out.append(d)
        if len(out) >= n:
            break
    return out


@router.get("/home", response_model=HomeResponse)
async def home():
    today = today_ist()
    t = today.isoformat()
    orgs = await org_map()
    docs = await db.events.find(visible(t), {"_id": 0}).sort([("start_date", 1)]).to_list(3000)
    pre = {x["key"]: x for x in presets()}
    we = pre["this_weekend"]
    open_ = lambda e: e["availability_status"] in ("available", "limited")  # noqa: E731
    soon = (today + timedelta(days=3)).isoformat()
    by_rank = sorted(docs, key=lambda e: (-STATUS_RANK[e["availability_status"]], e["start_date"]))
    sections = [
        ("this_weekend", "Upcoming Treks This Weekend", f"{we['date_from']} → {we['date_to']}",
         [e for e in by_rank if e["start_date"] <= we["date_to"] and e["end_date"] >= we["date_from"] and e["availability_status"] != "cancelled"]),
        ("last_minute", "Last-Minute Trek Opportunities", "Seats confirmed on the organizer's calendar, departing in the next 3 days",
         [e for e in docs if e["start_date"] <= soon and open_(e)]),
        ("near_mumbai", "Popular Destinations Near Mumbai", "Departing Mumbai, Thane or Navi Mumbai",
         [e for e in by_rank if MUMBAI_METRO & set(e.get("departure_cities") or [])]),
        ("nashik_igatpuri", "Explore Nashik and Igatpuri", "Harihar, Kalsubai, Bhandardara and the northern Sahyadris",
         [e for e in by_rank if e["region"] in ("Nashik & Igatpuri", "Bhandardara & Akole")]),
        ("pune_lonavala", "Explore Pune and Lonavala", "Forts and trails around Pune, Lonavala and Tamhini",
         [e for e in by_rank if e["region"] in ("Pune & Sinhagad", "Lonavala & Maval", "Tamhini & Mulshi")]),
        ("budget", "Budget Treks Under ₹1,000", "Lowest listed per-person price under ₹1,000",
         sorted([e for e in docs if e.get("price") and e["price"] < 1000], key=lambda e: (-STATUS_RANK[e["availability_status"]], e["price"]))),
        ("beginner", "Beginner-Friendly Treks", "Organizer-graded as beginner or easy",
         [e for e in by_rank if e.get("difficulty") in ("Beginner", "Easy")]),
        ("recently_verified", "Recently Verified Events", "Most recently checked against organizer booking calendars",
         sorted([e for e in docs if e.get("availability_source") == "booking_calendar"], key=lambda e: e.get("last_checked_at") or datetime(2000, 1, 1), reverse=True)),
    ]
    counts: dict[str, int] = {}
    for e in docs:
        counts[e["organizer_id"]] = counts.get(e["organizer_id"], 0) + 1
    org_list = sorted([Organizer(**o, upcoming_count=counts.get(o["id"], 0)) for o in orgs.values() if o.get("active")],
                      key=lambda o: -o.upcoming_count)
    return HomeResponse(
        sections=[HomeSection(key=k, title=ti, subtitle=st, items=[to_event(d, orgs) for d in _one_per_tour(items, 8)]) for k, ti, st, items in sections],
        organizers=org_list, data_status=await data_status())


@router.get("/treks/{event_id}", response_model=TrekDetailResponse)
async def trek_detail(event_id: str):
    doc = await db.events.find_one({"id": event_id, "removed_at": None}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="This trek is no longer listed (it may have expired or been removed).")
    today = today_ist().isoformat()
    orgs = await org_map()
    same = await db.events.find({**visible(today), "source_url": doc["source_url"], "id": {"$ne": event_id}}, {"_id": 0}).sort("start_date", 1).to_list(8)
    others = await db.events.find({**visible(today), "destination": doc["destination"], "organizer_id": {"$ne": doc["organizer_id"]},
                                   "start_date": {"$gte": doc["start_date"], "$lte": doc["end_date"]}}, {"_id": 0}).to_list(12)
    lo = (datetime.strptime(doc["start_date"], "%Y-%m-%d") - timedelta(days=7)).strftime("%Y-%m-%d")
    hi = (datetime.strptime(doc["start_date"], "%Y-%m-%d") + timedelta(days=7)).strftime("%Y-%m-%d")
    sim = await db.events.find({"removed_at": None, "start_date": {"$gte": max(lo, today), "$lte": hi}, "destination": {"$ne": doc["destination"]},
                                "region": doc["region"], "availability_status": {"$in": ["available", "limited", "contact_to_confirm"]}}, {"_id": 0}).to_list(200)
    if len(sim) < 3:
        sim += await db.events.find({"removed_at": None, "start_date": {"$gte": max(lo, today), "$lte": hi}, "destination": {"$ne": doc["destination"]},
                                     "availability_status": {"$in": ["available", "limited"]}}, {"_id": 0}).to_list(200)
    o = orgs.get(doc["organizer_id"])
    d = destination_by_name(doc["destination"])
    return TrekDetailResponse(
        event=to_event(doc, orgs), organizer=Organizer(**o) if o else None,
        same_trip_dates=[to_event(x, orgs) for x in same], other_organizers=[to_event(x, orgs) for x in others],
        similar=[to_event(x, orgs) for x in _one_per_tour(sim, 6)],
        destination_info=DestinationInfo(name=d[0], region=d[2]) if d else DestinationInfo(name=doc["destination"], region=doc["region"]))


@router.post("/treks/{event_id}/refresh", response_model=RefreshResponse, dependencies=[Depends(limiter("refresh", 6))])
async def refresh_trek(event_id: str):
    doc = await db.events.find_one({"id": event_id, "removed_at": None}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Trek not found")
    last = doc.get("last_checked_at")
    if last and datetime.now(timezone.utc) - last.replace(tzinfo=timezone.utc) < timedelta(minutes=2):
        ok, msg = True, "Checked less than 2 minutes ago — showing the latest data."
    else:
        try:
            ok, msg = await asyncio.wait_for(refresh_event(doc), timeout=45)
        except asyncio.TimeoutError:
            ok, msg = False, "The organizer's site took too long to respond. Showing the last checked data."
    orgs = await org_map()
    new = await db.events.find_one({"id": event_id}, {"_id": 0})
    if new and new.get("removed_at"):
        return RefreshResponse(ok=ok, message="This departure is no longer on the organizer's booking calendar.", event=None)
    return RefreshResponse(ok=ok, message=msg, event=to_event(new, orgs) if new else None)


@router.get("/organizers", response_model=list[Organizer])
async def organizers():
    t = today_ist().isoformat()
    counts = {r["_id"]: r["n"] async for r in db.events.aggregate([{"$match": visible(t)}, {"$group": {"_id": "$organizer_id", "n": {"$sum": 1}}}])}
    docs = await db.organizers.find({"active": True}, {"_id": 0}).to_list(500)
    return sorted([Organizer(**o, upcoming_count=counts.get(o["id"], 0)) for o in docs], key=lambda o: -o.upcoming_count)


@router.get("/organizers/{organizer_id}", response_model=OrganizerDetail)
async def organizer_detail(organizer_id: str):
    o = await db.organizers.find_one({"id": organizer_id}, {"_id": 0})
    if not o:
        raise HTTPException(status_code=404, detail="Organizer not found")
    t = today_ist().isoformat()
    docs = await db.events.find({**visible(t), "organizer_id": organizer_id}, {"_id": 0}).sort("start_date", 1).to_list(300)
    orgs = {o["id"]: o}
    return OrganizerDetail(organizer=Organizer(**o, upcoming_count=len(docs)), events=[to_event(d, orgs) for d in docs])


@router.post("/finder/parse", response_model=ParseResponse, dependencies=[Depends(limiter("finder", 60))])
async def finder_parse(body: ParseRequest):
    r = parse_query(body.text)
    return ParseResponse(filters=FinderFilters(**r["filters"]), chips=[Chip(**c) for c in r["chips"]], notes=r["notes"])


@router.post("/reports", response_model=MessageResponse, dependencies=[Depends(limiter("reports", 5))])
async def report_listing(body: ReportCreate, request: Request):
    ev = await db.events.find_one({"id": body.event_id}, {"_id": 0, "name": 1})
    if not ev:
        raise HTTPException(status_code=404, detail="Trek not found")
    user = optional_user(request)
    await db.reports.insert_one({"id": str(uuid.uuid4()), "event_id": body.event_id, "event_name": ev["name"], "reason": body.reason,
                                 "details": body.details.strip(), "status": "open", "user_id": user["user_id"] if user else None,
                                 "created_at": datetime.now(timezone.utc), "resolved_at": None})
    return MessageResponse(message="Thanks — an admin will review this listing.")
