"""Code search inside one repository."""

import time
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from app.deps import CurrentUser, DbSession
from app.embeddings import Embedder
from app.providers import get_embedder
from app.routes.repositories import get_owned_repository
from app.schemas import SearchOut, SearchResultOut
from app.search import search, search_files, snippet

router = APIRouter(prefix="/repositories", tags=["search"])


# GET /api/repositories/{id}/search: pehle check karta hai ki repo isi user ka hai, phir search
# chalata hai aur har result ke saath chhota snippet aur match wali lines bhejta hai. Saath mein jin
# files ke naam match karte hain woh bhi.
@router.get("/{repository_id}/search", response_model=SearchOut)
def search_repository(
    repository_id: int,
    db: DbSession,
    user: CurrentUser,
    embedder: Annotated[Embedder | None, Depends(get_embedder)],
    q: Annotated[str, Query(min_length=1, max_length=300)],
    mode: Literal["keyword", "semantic", "hybrid"] = "hybrid",
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> SearchOut:
    get_owned_repository(db, user, repository_id)
    started = time.perf_counter()
    outcome = search(db, repository_id, q, mode, embedder, limit)
    results = []
    for hit in outcome.hits:
        start_line, text = snippet(hit)
        results.append(
            SearchResultOut(
                chunk_id=hit.chunk_id,
                path=hit.path,
                language=hit.language,
                symbol=hit.symbol,
                kind=hit.kind,
                start_line=hit.start_line,
                end_line=hit.end_line,
                score=hit.score,
                match_lines=hit.match_lines,
                snippet_start_line=start_line,
                snippet=text,
            )
        )
    return SearchOut(
        query=q,
        mode=outcome.mode,
        notice=outcome.notice,
        took_ms=round((time.perf_counter() - started) * 1000),
        results=results,
        files=search_files(db, repository_id, q),
    )
