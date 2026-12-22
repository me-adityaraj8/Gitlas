"""GET /api/health: is the API up, can it reach the database, which AI features are on?"""

from typing import Annotated

from fastapi import APIRouter, Depends, Response
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.deps import DbSession
from app.embeddings import Embedder
from app.llm import LLM
from app.oauth import OAuthClient
from app.providers import get_embedder, get_llm, get_oauth_clients
from app.schemas import HealthOut

router = APIRouter(tags=["health"])


# GET /api/health: batata hai ki API chal raha hai, DB tak pahunch hai ya nahi, aur kaunse AI
# features on hain. DB down ho toh 503, taaki hosting ka monitor samajh jaaye. Frontend bhi isi se
# features dikhata/chhupata hai.
@router.get("/health", response_model=HealthOut)
def health(
    response: Response,
    db: DbSession,
    embedder: Annotated[Embedder | None, Depends(get_embedder)],
    llm: Annotated[LLM | None, Depends(get_llm)],
    oauth_clients: Annotated[dict[str, OAuthClient], Depends(get_oauth_clients)],
) -> HealthOut:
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
        semantic_search=embedder is not None,
        assistant=llm is not None,
        sign_in_with=list(oauth_clients),
    )
