"""Per-user daily question limit.

Every answer a model wrote and every generated guide counts as one question. The
count resets at midnight UTC. It is computed from stored rows, so it survives
restarts and needs no extra table.
"""

from datetime import UTC, datetime, time

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Conversation, Message, RepoGuide, Repository, User


# Aaj raat 12 baje (UTC) ka time deta hai. Daily question limit isi time se ginni shuru hoti hai.
def start_of_today() -> datetime:
    return datetime.combine(datetime.now(UTC).date(), time.min, tzinfo=UTC)


# User ne aaj kitne sawaal pooche, woh ginta hai: model ke likhe answers plus banaye gaye guides.
# Model na chala ho (model khaali) toh woh jawab nahi gina jaata. Alag counter table nahi chahiye.
def questions_today(db: Session, user: User) -> int:
    since = start_of_today()
    answers = db.scalar(
        select(func.count())
        .select_from(Message)
        .join(Conversation, Conversation.id == Message.conversation_id)
        .where(
            Conversation.user_id == user.id,
            Message.role == "assistant",
            Message.model.is_not(None),  # answers no model wrote are free
            Message.created_at >= since,
        )
    )
    guides = db.scalar(
        select(func.count())
        .select_from(RepoGuide)
        .join(Repository, Repository.id == RepoGuide.repository_id)
        .where(Repository.user_id == user.id, RepoGuide.created_at >= since)
    )
    return answers + guides


# Model ko call karne se pehle dekhta hai ki user ki aaj ki limit bachi hai ya nahi. Limit poori ho
# toh 429 error, isse model ka kharcha control mein rehta hai.
def check_question_quota(db: Session, user: User) -> None:
    if questions_today(db, user) >= settings.max_questions_per_day:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"You've used today's {settings.max_questions_per_day} questions. "
            "The limit resets at midnight UTC.",
        )
