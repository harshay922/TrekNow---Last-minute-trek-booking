"""Roles: stored per user in the app DB (users collection), enforced on every request."""

import os

import requests
from fastapi import Depends, HTTPException, Request
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from clerk_auth import require_user
from lib.db import db

ROLES = ["admin", "member"]
DEFAULT_ROLE = "member"
RETIRED_ROLES: dict[str, str] = {}
RANK = {r: len(ROLES) - i for i, r in enumerate(ROLES)}

ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
IN_ENV = {"env": {"$in": [ENV, None]}}


def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE


async def move_retired_roles():
    for old, new in RETIRED_ROLES.items():
        await db.users.update_many({"role": old}, {"$set": {"role": new}})


def _clerk_user(user_id: str) -> dict:
    r = requests.get(
        f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
        headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"},
    )
    r.raise_for_status()
    return r.json()


def _is_admin_email(info: dict) -> bool:
    admins = {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}
    return any(
        e["email_address"].lower() in admins and (e.get("verification") or {}).get("status") == "verified"
        for e in info.get("email_addresses", [])
    )


def _primary_email(info: dict) -> str | None:
    pid = info.get("primary_email_address_id")
    for e in info.get("email_addresses", []):
        if e.get("id") == pid:
            return e["email_address"]
    return info["email_addresses"][0]["email_address"] if info.get("email_addresses") else None


async def current_member(user: dict = Depends(require_user)) -> dict:
    uid = user["user_id"]
    member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member is None or not member.get("role"):
        info = _clerk_user(uid)
        role = "admin" if _is_admin_email(info) else DEFAULT_ROLE
        email = _primary_email(info)
        await db.users.update_one({"user_id": uid, "role": {"$in": [None, ""]}}, {"$set": {"role": role}})
        try:
            from datetime import datetime, timezone
            member = await db.users.find_one_and_update(
                {"user_id": uid},
                {"$setOnInsert": {"user_id": uid, "role": role, "email": email,
                                  "name": " ".join(x for x in [info.get("first_name"), info.get("last_name")] if x) or None,
                                  "created_at": datetime.now(timezone.utc),
                                  "prefs": {"departure_city": None, "budget_max": None, "notify_in_app": True, "notify_email": False}}},
                upsert=True, projection={"_id": 0}, return_document=ReturnDocument.AFTER,
            )
        except DuplicateKeyError:
            member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member.get("env") != ENV:
        await db.users.update_one({"user_id": uid}, {"$set": {"env": ENV}})
    return {**member, "env": ENV, "role": effective_role(member.get("role"))}


def require_role(*roles: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(status_code=403, detail="Not allowed")
        return member
    return check


def optional_user(request: Request) -> dict | None:
    """Signed-in user if a valid token is present, else None (browsing never needs login)."""
    try:
        return require_user(request)
    except HTTPException:
        return None
