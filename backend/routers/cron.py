"""Platform cron webhook: authenticates, records the run id, and starts the crawl in the background."""

import asyncio
import hmac
import os
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request

from crawler.runner import run_crawl
from lib.db import db

router = APIRouter(prefix="/cron")
_tasks: set = set()


@router.post("/crawl")
async def cron_crawl(request: Request):
    # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
    secret = os.environ.get("WEBHOOK_CRON_SECRET", "")
    auth = request.headers.get("authorization", "")
    token = auth[7:] if auth.lower().startswith("bearer ") else ""
    if not secret or not token or not hmac.compare_digest(token, secret):
        raise HTTPException(status_code=401, detail="Unauthorized")
    try:
        body = await request.json()
    except Exception:
        body = {}
    if body is not None and not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Invalid body")
    run_id = request.headers.get("x-webhook-id") or (body or {}).get("run_id") or datetime.now(timezone.utc).isoformat()
    res = await db.cron_deliveries.update_one({"run_id": run_id}, {"$setOnInsert": {"run_id": run_id, "at": datetime.now(timezone.utc)}}, upsert=True)
    if res.upserted_id is None:
        return {"ok": True, "duplicate": True}
    task = asyncio.create_task(run_crawl("cron"))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return {"ok": True, "accepted": True}
