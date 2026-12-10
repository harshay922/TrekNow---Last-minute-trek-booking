"""Signed-in user endpoints: profile/prefs, saved treks & organizers, history, alerts, notifications, account deletion."""

import os
import uuid
from datetime import datetime, timezone

import requests
from fastapi import APIRouter, Depends, HTTPException
from starlette.concurrency import run_in_threadpool

from lib.db import db
from lib.roles import current_member
from models.schemas import (Alert, AlertCreate, AlertPatch, MeResponse, MessageResponse, Notification, Organizer,
                            OrganizerContact, Prefs, SavedOrganizer, SavedTrek, SearchHistoryItem, Snapshot, TrekEvent)

router = APIRouter(prefix="/me")
WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def now() -> datetime:
    return datetime.now(timezone.utc)


@router.get("", response_model=MeResponse)
async def me(m: dict = Depends(current_member)):
    uid = m["user_id"]
    return MeResponse(
        user_id=uid, role=m["role"], email=m.get("email"), prefs=Prefs(**(m.get("prefs") or {})),
        saved_trek_ids=[d["event_id"] async for d in db.saved_treks.find({"user_id": uid}, {"event_id": 1})],
        saved_organizer_ids=[d["organizer_id"] async for d in db.saved_organizers.find({"user_id": uid}, {"organizer_id": 1})],
        unread_notifications=await db.notifications.count_documents({"user_id": uid, "read": False}))


@router.put("/prefs", response_model=Prefs)
async def set_prefs(body: Prefs, m: dict = Depends(current_member)):
    await db.users.update_one({"user_id": m["user_id"]}, {"$set": {"prefs": body.model_dump()}})
    return body


@router.get("/saved-treks", response_model=list[SavedTrek])
async def saved_treks(m: dict = Depends(current_member)):
    rows = await db.saved_treks.find({"user_id": m["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(500)
    evs = {e["id"]: e async for e in db.events.find({"id": {"$in": [r["event_id"] for r in rows]}, "removed_at": None}, {"_id": 0})}
    orgs = {o["id"]: o async for o in db.organizers.find({}, {"_id": 0})}
    out = []
    for r in rows:
        e = evs.get(r["event_id"])
        ev = TrekEvent(**e, organizer=OrganizerContact(**orgs[e["organizer_id"]]) if e["organizer_id"] in orgs else None) if e else None
        out.append(SavedTrek(event_id=r["event_id"], created_at=r["created_at"], snapshot=Snapshot(**r["snapshot"]), event=ev))
    return out


@router.post("/saved-treks/{event_id}", response_model=MessageResponse)
async def save_trek(event_id: str, m: dict = Depends(current_member)):
    e = await db.events.find_one({"id": event_id}, {"_id": 0})
    if not e:
        raise HTTPException(status_code=404, detail="Trek not found")
    snap = {"name": e["name"], "organizer_name": e["organizer_name"], "start_date": e["start_date"], "destination": e["destination"]}
    await db.saved_treks.update_one({"user_id": m["user_id"], "event_id": event_id},
                                    {"$setOnInsert": {"user_id": m["user_id"], "event_id": event_id, "snapshot": snap, "created_at": now()}}, upsert=True)
    return MessageResponse(message="Saved")


@router.delete("/saved-treks/{event_id}", response_model=MessageResponse)
async def unsave_trek(event_id: str, m: dict = Depends(current_member)):
    await db.saved_treks.delete_one({"user_id": m["user_id"], "event_id": event_id})
    return MessageResponse(message="Removed")


@router.get("/saved-organizers", response_model=list[SavedOrganizer])
async def saved_orgs(m: dict = Depends(current_member)):
    rows = await db.saved_organizers.find({"user_id": m["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(500)
    orgs = {o["id"]: o async for o in db.organizers.find({"id": {"$in": [r["organizer_id"] for r in rows]}}, {"_id": 0})}
    return [SavedOrganizer(organizer_id=r["organizer_id"], created_at=r["created_at"],
                           organizer=Organizer(**orgs[r["organizer_id"]]) if r["organizer_id"] in orgs else None) for r in rows]


@router.post("/saved-organizers/{organizer_id}", response_model=MessageResponse)
async def save_org(organizer_id: str, m: dict = Depends(current_member)):
    if not await db.organizers.find_one({"id": organizer_id}):
        raise HTTPException(status_code=404, detail="Organizer not found")
    await db.saved_organizers.update_one({"user_id": m["user_id"], "organizer_id": organizer_id},
                                         {"$setOnInsert": {"user_id": m["user_id"], "organizer_id": organizer_id, "created_at": now()}}, upsert=True)
    return MessageResponse(message="Saved")


@router.delete("/saved-organizers/{organizer_id}", response_model=MessageResponse)
async def unsave_org(organizer_id: str, m: dict = Depends(current_member)):
    await db.saved_organizers.delete_one({"user_id": m["user_id"], "organizer_id": organizer_id})
    return MessageResponse(message="Removed")


@router.get("/history", response_model=list[SearchHistoryItem])
async def history(m: dict = Depends(current_member)):
    rows = await db.search_history.find({"user_id": m["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(30)
    return [SearchHistoryItem(**r) for r in rows]


@router.delete("/history", response_model=MessageResponse)
async def clear_history(m: dict = Depends(current_member)):
    await db.search_history.update_many({"user_id": m["user_id"]}, {"$set": {"user_id": None}})  # keep anonymous stats only
    return MessageResponse(message="Search history cleared")


def _alert_label(c: dict) -> str:
    parts = ["Seats open up" if c.get("kind") == "becomes_available" else "New treks"]
    if c.get("destination"):
        parts.append(f"to {c['destination']}")
    if c.get("city"):
        parts.append(f"from {c['city']}")
    if c.get("weekday") is not None:
        parts.append(f"on {WEEKDAY_NAMES[c['weekday']]}s")
    if c.get("max_price"):
        parts.append(f"under ₹{c['max_price']:,}")
    if c.get("date_from"):
        parts.append(f"from {c['date_from']}" + (f" to {c['date_to']}" if c.get("date_to") else ""))
    return " ".join(parts)


@router.get("/alerts", response_model=list[Alert])
async def alerts(m: dict = Depends(current_member)):
    return [Alert(**a) for a in await db.alerts.find({"user_id": m["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)]


@router.post("/alerts", response_model=Alert)
async def create_alert(body: AlertCreate, m: dict = Depends(current_member)):
    if await db.alerts.count_documents({"user_id": m["user_id"]}) >= 20:
        raise HTTPException(status_code=400, detail="You can have up to 20 alerts.")
    c = body.criteria.model_dump()
    doc = {"id": str(uuid.uuid4()), "user_id": m["user_id"], "label": body.label or _alert_label(c), "criteria": c,
           "method": body.method, "active": True, "last_checked_at": now(), "created_at": now(), "matches_count": 0}
    await db.alerts.insert_one(dict(doc))
    return Alert(**doc)


@router.patch("/alerts/{alert_id}", response_model=Alert)
async def patch_alert(alert_id: str, body: AlertPatch, m: dict = Depends(current_member)):
    a = await db.alerts.find_one_and_update({"id": alert_id, "user_id": m["user_id"]}, {"$set": {"active": body.active}},
                                            projection={"_id": 0}, return_document=True)
    if not a:
        raise HTTPException(status_code=404, detail="Not found")
    return Alert(**a)


@router.delete("/alerts/{alert_id}", response_model=MessageResponse)
async def delete_alert(alert_id: str, m: dict = Depends(current_member)):
    r = await db.alerts.delete_one({"id": alert_id, "user_id": m["user_id"]})
    if not r.deleted_count:
        raise HTTPException(status_code=404, detail="Not found")
    return MessageResponse(message="Alert deleted")


@router.get("/notifications", response_model=list[Notification])
async def notifications(m: dict = Depends(current_member)):
    return [Notification(**n) for n in await db.notifications.find({"user_id": m["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)]


@router.post("/notifications/read-all", response_model=MessageResponse)
async def read_all(m: dict = Depends(current_member)):
    await db.notifications.update_many({"user_id": m["user_id"], "read": False}, {"$set": {"read": True}})
    return MessageResponse(message="All caught up")


@router.delete("", response_model=MessageResponse)
async def delete_account(m: dict = Depends(current_member)):
    """User-initiated: remove the account and every personal record tied to it."""
    uid = m["user_id"]
    if m["role"] == "admin" and await db.users.count_documents({"role": "admin"}) <= 1:
        raise HTTPException(status_code=409, detail="You are the only admin — promote another admin first.")
    for coll in ("saved_treks", "saved_organizers", "alerts", "notifications"):
        await db[coll].delete_many({"user_id": uid})
    await db.search_history.update_many({"user_id": uid}, {"$set": {"user_id": None}})
    await db.reports.update_many({"user_id": uid}, {"$set": {"user_id": None}})
    await db.users.delete_one({"user_id": uid})

    def _clerk_delete():
        try:
            requests.delete(f"https://api.clerk.com/v1/users/{uid}", timeout=10,
                            headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"})
        except requests.RequestException:
            pass
    await run_in_threadpool(_clerk_delete)
    return MessageResponse(message="Your account and personal data have been deleted.")
