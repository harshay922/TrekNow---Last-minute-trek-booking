"""Admin-only endpoints (role checked from the DB on every request)."""

import asyncio
import re
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query

from crawler.runner import get_settings, run_crawl
from lib.catalog import destination_by_name, normalize_phone
from lib.db import db
from lib.fetch import FetchError, validate_public_url
from lib.ist import today_ist
from lib.roles import IN_ENV, RANK, ROLES, effective_role, require_role
from models.schemas import (AdminEventsResponse, AdminStats, AdminUser, AdminUsersResponse, Candidate, CountItem, CrawlRun,
                            EventIn, EventPatch, MessageResponse, Organizer, OrganizerIn, OrganizerPatch, Report,
                            ReportPatch, RoleIn, Settings, SourceLog, TrekEvent)

router = APIRouter(prefix="/admin", dependencies=[Depends(require_role("admin"))])
users_router = APIRouter()
_tasks: set = set()


def now() -> datetime:
    return datetime.now(timezone.utc)


def _clean_url(u: str | None) -> str | None:
    if not u:
        return None
    u = u.strip()
    try:
        validate_public_url(u)
    except FetchError as exc:
        raise HTTPException(status_code=422, detail=f"Invalid URL {u!r}: {exc}")
    return u


def _contact_fields(d: dict) -> dict:
    out = dict(d)
    for k in ("website", "instagram_url", "booking_url"):
        if k in out:
            out[k] = _clean_url(out[k])
    for k in ("phone", "whatsapp"):
        if out.get(k):
            n = normalize_phone(out[k])
            if not n:
                raise HTTPException(status_code=422, detail=f"{k} must be a valid Indian phone number")
            out[k] = n
    if out.get("phone"):
        out["phones"] = [out["phone"]]
    if out.get("instagram_url"):
        m = re.match(r"https?://(?:www\.)?instagram\.com/([A-Za-z0-9_.]{2,30})", out["instagram_url"])
        out["instagram_handle"] = m.group(1) if m else None
    if out.get("email") and not re.match(r"^[^@\s]+@[^@\s]+\.[a-z]{2,}$", out["email"], re.I):
        raise HTTPException(status_code=422, detail="Invalid email")
    return out


@router.get("/stats", response_model=AdminStats)
async def stats():
    t = today_ist().isoformat()
    vis = {"removed_at": None, "start_date": {"$gte": t}}
    week = now() - timedelta(days=7)
    top = [CountItem(label=r["_id"], count=r["n"]) async for r in db.search_history.aggregate([
        {"$match": {"destination": {"$ne": None}, "created_at": {"$gte": week}}},
        {"$group": {"_id": "$destination", "n": {"$sum": 1}}}, {"$sort": {"n": -1}}, {"$limit": 8}])]
    runs = await db.crawl_runs.find({}, {"_id": 0}).sort("started_at", -1).to_list(10)
    req24 = sum(r.get("requests_made", 0) for r in runs if r["started_at"].replace(tzinfo=timezone.utc) > now() - timedelta(days=1))
    return AdminStats(
        total_organizers=await db.organizers.count_documents({}),
        upcoming_events=await db.events.count_documents(vis),
        verified_availability=await db.events.count_documents({**vis, "availability_status": {"$in": ["available", "limited", "sold_out"]}}),
        requiring_confirmation=await db.events.count_documents({**vis, "$or": [{"availability_status": "contact_to_confirm"}, {"conflicts.0": {"$exists": True}}]}),
        recently_updated=await db.events.count_documents({**vis, "last_checked_at": {"$gte": now() - timedelta(hours=24)}}),
        failed_extractions=await db.source_logs.count_documents({"$or": [{"fetch_status": "error"}, {"extraction_status": "failed"}], "last_fetched_at": {"$gte": week}}),
        flagged_events=await db.events.count_documents({**vis, "flagged": True}),
        open_reports=await db.reports.count_documents({"status": "open"}),
        searches_total=await db.search_history.count_documents({}),
        searches_7d=await db.search_history.count_documents({"created_at": {"$gte": week}}),
        zero_result_searches_7d=await db.search_history.count_documents({"created_at": {"$gte": week}, "results_count": 0}),
        top_destinations=top, runs=[CrawlRun(**r) for r in runs], requests_24h=req24,
        scheduled_refresh="Every 6 hours via platform cron (POST /api/cron/crawl)")


@router.post("/refresh", response_model=MessageResponse)
async def trigger_refresh(discovery: bool = True):
    if await db.crawl_runs.find_one({"status": "running", "started_at": {"$gte": now() - timedelta(minutes=30)}}):
        return MessageResponse(ok=False, message="A refresh is already running.")
    task = asyncio.create_task(run_crawl("admin", with_discovery=discovery))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return MessageResponse(message="Refresh started — this takes a few minutes. Reload stats to follow progress.")


@router.get("/organizers", response_model=list[Organizer])
async def list_orgs():
    t = today_ist().isoformat()
    counts = {r["_id"]: r["n"] async for r in db.events.aggregate([{"$match": {"removed_at": None, "start_date": {"$gte": t}}},
                                                                    {"$group": {"_id": "$organizer_id", "n": {"$sum": 1}}}])}
    return [Organizer(**o, upcoming_count=counts.get(o["id"], 0)) for o in await db.organizers.find({}, {"_id": 0}).sort("name", 1).to_list(1000)]


@router.post("/organizers", response_model=Organizer)
async def create_org(body: OrganizerIn):
    d = _contact_fields(body.model_dump())
    doc = {"id": str(uuid.uuid4()), **d, "phones": d.get("phones") or [], "discovered_via": "admin",
           "verification_status": "verified" if (d.get("phone") or d.get("email") or d.get("whatsapp")) else "unverified",
           "last_verified_at": now() if (d.get("phone") or d.get("email")) else None, "created_at": now(), "updated_at": now()}
    await db.organizers.insert_one(dict(doc))
    return Organizer(**doc)


@router.patch("/organizers/{org_id}", response_model=Organizer)
async def patch_org(org_id: str, body: OrganizerPatch):
    d = _contact_fields(body.model_dump(exclude_unset=True))
    d["updated_at"] = now()
    if d.get("verification_status") == "verified":
        d["last_verified_at"] = now()
    o = await db.organizers.find_one_and_update({"id": org_id}, {"$set": d}, projection={"_id": 0}, return_document=True)
    if not o:
        raise HTTPException(status_code=404, detail="Not found")
    if "name" in d:
        await db.events.update_many({"organizer_id": org_id}, {"$set": {"organizer_name": d["name"]}})
    return Organizer(**o)


@router.delete("/organizers/{org_id}", response_model=MessageResponse)
async def delete_org(org_id: str):
    r = await db.organizers.delete_one({"id": org_id})
    if not r.deleted_count:
        raise HTTPException(status_code=404, detail="Not found")
    await db.events.update_many({"organizer_id": org_id, "removed_at": None}, {"$set": {"removed_at": now(), "removed_reason": "organizer removed by admin"}})
    return MessageResponse(message="Organizer removed and its listings hidden")


@router.get("/events", response_model=AdminEventsResponse)
async def list_events(q: str = Query("", max_length=100), only: str = Query("all", pattern=r"^(all|flagged|confirm|conflicts)$"),
                      page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100)):
    query: dict = {"removed_at": None, "start_date": {"$gte": today_ist().isoformat()}}
    if q:
        rx = re.escape(q)
        query["$or"] = [{"name": {"$regex": rx, "$options": "i"}}, {"organizer_name": {"$regex": rx, "$options": "i"}}, {"destination": {"$regex": rx, "$options": "i"}}]
    if only == "flagged":
        query["flagged"] = True
    elif only == "confirm":
        query["availability_status"] = "contact_to_confirm"
    elif only == "conflicts":
        query["conflicts.0"] = {"$exists": True}
    total = await db.events.count_documents(query)
    docs = await db.events.find(query, {"_id": 0}).sort([("start_date", 1)]).skip((page - 1) * page_size).limit(page_size).to_list(page_size)
    return AdminEventsResponse(items=[TrekEvent(**d) for d in docs], total=total)


@router.post("/events", response_model=TrekEvent)
async def create_event(body: EventIn):
    o = await db.organizers.find_one({"id": body.organizer_id}, {"_id": 0})
    if not o:
        raise HTTPException(status_code=422, detail="Unknown organizer")
    if body.availability_status in ("available", "limited", "sold_out", "cancelled") and len(body.availability_evidence.strip()) < 5:
        raise HTTPException(status_code=422, detail="Availability evidence is required for this status")
    d = destination_by_name(body.destination)
    doc = {**body.model_dump(), "id": str(uuid.uuid4()), "organizer_name": o["name"], "destination": d[0] if d else body.destination,
           "region": d[2] if d else "Maharashtra", "end_date": body.end_date or body.start_date, "currency": "INR",
           "overnight": bool(body.end_date and body.end_date > body.start_date), "source_url": _clean_url(body.source_url),
           "booking_url": _clean_url(body.booking_url), "availability_evidence": body.availability_evidence or "Added by TrekNow admin; contact organizer to confirm seats.",
           "availability_source": "admin", "confidence": "medium", "last_checked_at": now(), "first_seen_at": now(),
           "admin_created": True, "removed_at": None, "conflicts": [], "flagged": False}
    await db.events.insert_one(dict(doc))
    return TrekEvent(**doc)


@router.patch("/events/{event_id}", response_model=TrekEvent)
async def patch_event(event_id: str, body: EventPatch):
    d = body.model_dump(exclude_unset=True)
    if d.get("availability_status") and d["availability_status"] != "contact_to_confirm" and not (d.get("availability_evidence") or "").strip():
        raise HTTPException(status_code=422, detail="Add evidence when correcting availability")
    lock = [k for k in d if k in ("name", "destination", "price", "difficulty", "availability_status", "availability_evidence")]
    upd: dict = {"$set": {**d, "last_checked_at": now()} if lock else d}
    if lock:
        upd["$addToSet"] = {"locked_fields": {"$each": lock}}
    if d.get("availability_status"):
        upd["$set"]["availability_source"] = "admin"
    e = await db.events.find_one_and_update({"id": event_id}, upd, projection={"_id": 0}, return_document=True)
    if not e:
        raise HTTPException(status_code=404, detail="Not found")
    return TrekEvent(**e)


@router.delete("/events/{event_id}", response_model=MessageResponse)
async def remove_event(event_id: str):
    r = await db.events.update_one({"id": event_id}, {"$set": {"removed_at": now(), "removed_reason": "removed by admin"}})
    if not r.matched_count:
        raise HTTPException(status_code=404, detail="Not found")
    return MessageResponse(message="Listing removed")


@router.post("/events/dedupe", response_model=MessageResponse)
async def dedupe():
    """Same organizer + destination + start date listed under different pages: keep the most recently checked."""
    groups = db.events.aggregate([
        {"$match": {"removed_at": None}}, {"$sort": {"last_checked_at": -1}},
        {"$group": {"_id": {"o": "$organizer_id", "d": "$destination", "s": "$start_date", "p": "$price"}, "ids": {"$push": "$id"}, "n": {"$sum": 1}}},
        {"$match": {"n": {"$gt": 1}}}])
    n = 0
    async for g in groups:
        r = await db.events.update_many({"id": {"$in": g["ids"][1:]}}, {"$set": {"removed_at": now(), "removed_reason": "duplicate"}})
        n += r.modified_count
    return MessageResponse(message=f"{n} duplicate listing(s) removed")


@router.get("/logs", response_model=list[SourceLog])
async def logs(failed: bool = False):
    q = {"$or": [{"fetch_status": "error"}, {"extraction_status": "failed"}]} if failed else {}
    return [SourceLog(**s) for s in await db.source_logs.find(q, {"_id": 0}).sort("last_fetched_at", -1).to_list(200)]


@router.get("/candidates", response_model=list[Candidate])
async def candidates():
    return [Candidate(**c) for c in await db.candidates.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)]


@router.post("/candidates/{cid}/dismiss", response_model=MessageResponse)
async def dismiss_candidate(cid: str):
    await db.candidates.update_one({"id": cid}, {"$set": {"status": "dismissed"}})
    return MessageResponse(message="Dismissed")


@router.get("/reports", response_model=list[Report])
async def reports():
    return [Report(**r) for r in await db.reports.find({}, {"_id": 0}).sort("created_at", -1).to_list(200)]


@router.patch("/reports/{rid}", response_model=Report)
async def patch_report(rid: str, body: ReportPatch):
    r = await db.reports.find_one_and_update({"id": rid}, {"$set": {"status": body.status, "resolved_at": now() if body.status != "open" else None}},
                                             projection={"_id": 0}, return_document=True)
    if not r:
        raise HTTPException(status_code=404, detail="Not found")
    return Report(**r)


@router.get("/settings", response_model=Settings)
async def get_settings_ep():
    return Settings(**await get_settings())


@router.put("/settings", response_model=Settings)
async def put_settings(body: Settings):
    await db.settings.update_one({"_id": "crawler"}, {"$set": body.model_dump()}, upsert=True)
    return body


@users_router.get("/users", response_model=AdminUsersResponse)
async def list_users(admin: dict = Depends(require_role("admin"))):
    people = await db.users.find(IN_ENV, {"_id": 0}).to_list(1000)
    return AdminUsersResponse(roles=[r for r in ROLES if RANK[r] <= RANK[admin["role"]]],
                              users=[AdminUser(**{**p, "role": effective_role(p.get("role"))}) for p in people])


@users_router.patch("/users/{user_id}/role", response_model=MessageResponse)
async def set_role(user_id: str, body: RoleIn, admin: dict = Depends(require_role("admin"))):
    if body.role not in ROLES or RANK[body.role] > RANK[admin["role"]]:
        raise HTTPException(status_code=403, detail="Not allowed")
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(status_code=404, detail="Not found")
    if (effective_role(target.get("role")) == "admin" and body.role != "admin"
            and await db.users.count_documents({"role": "admin", **IN_ENV}) <= 1):
        raise HTTPException(status_code=409, detail="Keep at least one admin")
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role}})
    return MessageResponse(message=f"Role set to {body.role}")
