"""FastAPI application: middleware, error handling and route registration."""

import logging
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.db import SessionLocal
from app.indexing import recover_interrupted_jobs
from app.mcp_server import McpEndpoint
from app.rate_limit import RateLimiter, client_ip
from app.routes import (
    auth,
    conversations,
    guide,
    health,
    issues,
    mcp_key,
    pulls,
    repositories,
    search,
    timeline,
    wiki,
)
from app.timeline import recover_interrupted_timelines
from app.wiki import recover_interrupted_wikis

logging.basicConfig(
    level=settings.log_level,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("gitlas")


# Server start hote waqt ek baar chalta hai. Pichhle process mein beech mein ruke indexing jobs aur
# wikis ko "failed" mark karta hai, warna woh hamesha "chal raha hai" dikhte. Vercel pe server ki
# doosri copy ka kaam abhi chal raha ho sakta hai, isliye wahan sirf purane jobs mark hote hain.
@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Runs once at startup: jobs that a previous process left half-done are marked failed."""
    try:
        with SessionLocal() as db:
            count = recover_interrupted_jobs(db, idle_seconds=settings.job_seconds)
            wikis = recover_interrupted_wikis(db, idle_seconds=settings.job_seconds)
            recover_interrupted_timelines(db, idle_seconds=settings.job_seconds)
        if count:
            logger.warning("Marked %s interrupted indexing job(s) as failed", count)
        if wikis:
            logger.warning("Marked %s interrupted wiki(s) as failed", wikis)
    except Exception:
        logger.exception("Couldn't check for interrupted indexing jobs (is the database up?)")
    yield


app = FastAPI(title="Gitlas API", version="0.1.0", lifespan=lifespan)

# A general per-IP ceiling for all API calls (the health check is exempt).
_requests = RateLimiter(limit=300, window_seconds=60)


# Har /api request pe IP ke hisaab se limit lagata hai (1 minute mein 300). Isse koi ek client
# server ko spam karke sabke liye slow nahi kar sakta.
@app.middleware("http")
async def limit_requests(request: Request, call_next):
    path = request.url.path
    if (
        path.startswith("/api/")
        and path != "/api/health"
        and not _requests.allow(client_ip(request))
    ):
        return JSONResponse(
            status_code=429, content={"detail": "Too many requests. Try again in a minute."}
        )
    return await call_next(request)


# Har request ka method, path, status aur time log karta hai, aur koi crash ho toh user ko saaf 500
# message deta hai. Debugging mein sabse pehle yahi logs kaam aate hain.
@app.middleware("http")
async def log_requests(request: Request, call_next):
    """Log every request with its status and duration, and turn crashes into a clean 500."""
    start = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        response = JSONResponse(
            status_code=500,
            content={"detail": "Something went wrong on our side. Please try again."},
        )
    elapsed_ms = (time.perf_counter() - start) * 1000
    logger.info(
        "%s %s -> %s (%.0f ms)",
        request.method,
        request.url.path,
        response.status_code,
        elapsed_ms,
    )
    return response


# Compress responses over 1 KB (wikis, file contents, search results) for browsers that accept it.
app.add_middleware(GZipMiddleware, minimum_size=1_000)

# Added last so it wraps everything above: even error responses get CORS headers.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(health.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
app.include_router(repositories.router, prefix="/api")
app.include_router(pulls.router, prefix="/api")
app.include_router(issues.router, prefix="/api")
app.include_router(timeline.router, prefix="/api")
app.include_router(search.router, prefix="/api")
app.include_router(conversations.router, prefix="/api")
app.include_router(guide.router, prefix="/api")
app.include_router(wiki.router, prefix="/api")
app.include_router(mcp_key.router, prefix="/api")
# Not a normal endpoint: the MCP SDK reads the request and writes the response itself.
app.add_route("/api/mcp", McpEndpoint(), include_in_schema=False)
