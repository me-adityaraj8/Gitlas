"""GET /api/health: is the API up, can it reach the database, which AI features are on?"""

from fastapi import APIRouter, Response
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.config import settings
from app.deps import DbSession
from app.schemas import HealthOut

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthOut)
def health(response: Response, db: DbSession) -> HealthOut:
    try:
        db.execute(text("SELECT 1"))
        database = "up"
    except SQLAlchemyError:
        database = "down"
        # 503 tells a load balancer or uptime monitor that the service is unhealthy.
        response.status_code = 503

    return HealthOut(
        status="ok" if database == "up" else "degraded",
        database=database,
        semantic_search=settings.voyage_api_key is not None,
        assistant=settings.anthropic_api_key is not None,
    )
