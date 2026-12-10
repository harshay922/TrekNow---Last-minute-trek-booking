import asyncio
import logging
import os
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

from lib.db import client, db, ensure_indexes  # noqa: E402

try:  # launched as `backend.server` (the default)
    from backend.clerk_auth import clerk_router, require_user  # noqa: F401
except ModuleNotFoundError:  # launched from inside backend/ as `server`
    from clerk_auth import clerk_router, require_user  # noqa: F401

from crawler.runner import run_crawl, seed_organizers  # noqa: E402
from lib import ratelimit  # noqa: E402
from lib.roles import move_retired_roles  # noqa: E402
from routers import admin, cron, me, public  # noqa: E402

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


async def _startup_tasks():
    await ensure_indexes()
    await move_retired_roles()
    await seed_organizers()
    await db.crawl_runs.update_many({"status": "running"}, {"$set": {"status": "interrupted"}})
    if await db.events.count_documents({}) == 0:
        await run_crawl("startup", with_discovery=False)


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.index_task = asyncio.create_task(_startup_tasks())
    yield
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()


app = FastAPI(lifespan=lifespan, title="TrekNow API")


@app.middleware("http")
async def rate_limit(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/") and not path.startswith("/api/__clerk") and not path.startswith("/api/cron"):
        if not ratelimit.check(f"global:{ratelimit.client_ip(request)}", 300, 60):
            return JSONResponse({"detail": "Too many requests — please slow down."}, status_code=429)
    return await call_next(request)


api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"message": "TrekNow API", "tagline": "Decide Today. Trek Tomorrow."}


api_router.include_router(public.router)
api_router.include_router(me.router)
api_router.include_router(admin.router)
api_router.include_router(admin.users_router)
api_router.include_router(cron.router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(clerk_router)  # /api/clerk/config and /api/__clerk/*
# Include the router in the main app — keep this last.
app.include_router(api_router)
