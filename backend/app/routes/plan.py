"""The user's plan: what it allows, what is used, and the early-access list for Pro."""

from datetime import UTC, datetime

from fastapi import APIRouter
from sqlalchemy import func, select

from app.deps import CurrentUser, DbSession
from app.models import Repository, User
from app.plans import plan_of
from app.schemas import EarlyAccessIn, UsageOut
from app.usage import (
    bytes_stored,
    count_used,
    credits_used,
    questions_left,
    start_of_month,
    start_of_today,
)

router = APIRouter(tags=["plan"])


# Plan ki limits aur ab tak ka istemaal ek saath jodta hai. Dono routes yahi jawab dete hain.
def _usage_out(db: DbSession, user: User) -> UsageOut:
    plan = plan_of(user)
    return UsageOut(
        plan=plan.name,
        early_access=user.early_access_at is not None,
        questions_today=count_used(db, user, "question", start_of_today()),
        questions_per_day=plan.questions_per_day,
        questions_left=questions_left(db, user),
        wikis_this_month=count_used(db, user, "wiki", start_of_month()),
        wikis_per_month=plan.wikis_per_month,
        credits_used=credits_used(db, user),
        credits_per_month=plan.credits_per_month,
        repositories=db.scalar(select(func.count()).where(Repository.user_id == user.id)),
        repositories_max=plan.repositories,
        bytes_stored=bytes_stored(db, user),
        bytes_stored_max=plan.bytes_stored,
        max_repo_files=plan.files_per_repository,
        max_repo_bytes=plan.bytes_per_repository,
    )


# GET /api/usage: user ka plan, uski limits aur ab tak kitna use hua. Dashboard ka meter, "questions
# left" aur add-repository form sab yahin se number lete hain.
@router.get("/usage", response_model=UsageOut)
def get_usage(db: DbSession, user: CurrentUser) -> UsageOut:
    return _usage_out(db, user)


# PUT /api/early-access: user ko Pro ki early-access list mein daalta ya hataata hai. Plan nahi
# badalta aur koi paisa nahi lagta; bas itna yaad rehta hai ki kisko Pro chahiye.
@router.put("/early-access", response_model=UsageOut)
def set_early_access(body: EarlyAccessIn, db: DbSession, user: CurrentUser) -> UsageOut:
    if not body.wanted:
        user.early_access_at = None
    elif user.early_access_at is None:  # asking twice keeps the first date
        user.early_access_at = datetime.now(UTC)
    db.commit()
    return _usage_out(db, user)
