"""The repository guide (a generated onboarding overview) and starter questions."""

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select

from app.deps import CurrentUser, DbSession
from app.llm import LLM, LLMError
from app.models import RepoGuide, Repository
from app.providers import get_llm
from app.rag import generate_guide, starter_questions
from app.routes.conversations import require_llm, require_ready
from app.routes.repositories import get_owned_repository
from app.schemas import GuideOut
from app.usage import check_question_quota, record_usage, start_of_today

logger = logging.getLogger("gitlas.assistant")
router = APIRouter(tags=["guide"])


# DB ke guide ko API response mein badalta hai aur batata hai ki guide purane commit ki hai
# (outdated) ya nahi.
def _guide_out(guide: RepoGuide, repo: Repository) -> GuideOut:
    out = GuideOut.model_validate(guide)
    out.outdated = guide.commit_sha != repo.commit_sha
    return out


# GET /api/repositories/{id}/guide: repo ka saved onboarding guide lautata hai; abhi tak bana nahi
# toh 404.
@router.get("/repositories/{repository_id}/guide", response_model=GuideOut)
def get_guide(repository_id: int, db: DbSession, user: CurrentUser) -> GuideOut:
    repo = get_owned_repository(db, user, repository_id)
    guide = db.scalar(select(RepoGuide).where(RepoGuide.repository_id == repo.id))
    if guide is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No guide has been generated yet.")
    return _guide_out(guide, repo)


# POST /api/repositories/{id}/guide: model se naya guide likhwata hai. Guide aaj hi isi commit pe
# bana ho toh 409 (bekaar model call nahi), aur daily question limit bhi check karta hai.
@router.post("/repositories/{repository_id}/guide", response_model=GuideOut)
def create_guide(
    repository_id: int,
    db: DbSession,
    user: CurrentUser,
    llm: Annotated[LLM | None, Depends(get_llm)],
) -> GuideOut:
    repo = get_owned_repository(db, user, repository_id)
    llm = require_llm(llm)
    require_ready(repo)
    existing = db.scalar(select(RepoGuide).where(RepoGuide.repository_id == repo.id))
    if (
        existing is not None
        and existing.commit_sha == repo.commit_sha
        and existing.created_at >= start_of_today()
    ):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This guide is already up to date. Regenerate it tomorrow or after re-indexing.",
        )
    check_question_quota(db, user)
    try:
        answer = generate_guide(db, repo, llm)
    except LLMError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(exc)) from None

    if existing is not None:
        db.delete(existing)
        db.flush()
    guide = RepoGuide(
        repository_id=repo.id,
        commit_sha=repo.commit_sha or "",
        content=answer.text,
        citations=answer.citations,
        evidence=answer.evidence,
        model=answer.model,
        input_tokens=answer.input_tokens,
        output_tokens=answer.output_tokens,
        latency_ms=answer.latency_ms,
    )
    db.add(guide)
    record_usage(db, user.id, "question")
    db.commit()
    logger.info(
        "guide repo=%s sources=%s tokens=%s/%s latency=%sms",
        repo.full_name,
        len(answer.sources),
        answer.input_tokens,
        answer.output_tokens,
        answer.latency_ms,
    )
    return _guide_out(guide, repo)


# GET /api/repositories/{id}/suggestions: assistant ke liye repo ke structure se bane shuruaati
# sawaal deta hai.
@router.get("/repositories/{repository_id}/suggestions", response_model=list[str])
def get_suggestions(repository_id: int, db: DbSession, user: CurrentUser) -> list[str]:
    return starter_questions(get_owned_repository(db, user, repository_id))
