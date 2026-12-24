"""What a user has used of their plan, and the checks that keep them inside it.

Every answer a model wrote, every guide and every wiki adds a row to `usage`. Counting those
rows, and not the answers themselves, means that deleting a conversation or a repository
doesn't give anything back. Days and months start at midnight UTC.
"""

from datetime import UTC, datetime, time

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import RepoFile, Repository, Usage, User
from app.plans import QUESTION_CREDITS, WIKI_CREDITS, plan_of

CREDITS = {"question": QUESTION_CREDITS, "wiki": WIKI_CREDITS}


# Aaj raat 12 baje (UTC) ka time deta hai. Daily question limit isi time se ginni shuru hoti hai.
def start_of_today() -> datetime:
    return datetime.combine(datetime.now(UTC).date(), time.min, tzinfo=UTC)


# Is mahine ki pehli tareekh (UTC) deta hai. Wikis aur credits isi din se gine jaate hain.
def start_of_month() -> datetime:
    return start_of_today().replace(day=1)


# Model ka ek kaam (question ya wiki) user ke hisaab mein likhta hai. Commit caller karta hai, taaki
# kaam aur uska hisaab ek saath save hon.
def record_usage(db: Session, user_id: int, kind: str) -> None:
    db.add(Usage(user_id=user_id, kind=kind, credits=CREDITS[kind]))


# `since` ke baad user ne kitne sawaal pooche ya kitni wikis likhwayi, woh ginta hai.
def count_used(db: Session, user: User, kind: str, since: datetime) -> int:
    return db.scalar(
        select(func.count()).where(
            Usage.user_id == user.id, Usage.kind == kind, Usage.created_at >= since
        )
    )


# Is mahine user ke kitne credits kharch hue. Sirf credits wale plan (Pro) mein limit hai.
def credits_used(db: Session, user: User) -> int:
    return db.scalar(
        select(func.coalesce(func.sum(Usage.credits), 0)).where(
            Usage.user_id == user.id, Usage.created_at >= start_of_month()
        )
    )


# User ke saare repos ka code milake kitne bytes hai. Plan ki storage limit isi se check hoti hai.
def bytes_stored(db: Session, user: User) -> int:
    return db.scalar(
        select(func.coalesce(func.sum(RepoFile.size_bytes), 0))
        .join(Repository, Repository.id == RepoFile.repository_id)
        .where(Repository.user_id == user.id)
    )


# Kitne sawaal bache hain: Free mein aaj ke, Pro mein bache credits jitne.
def questions_left(db: Session, user: User) -> int:
    plan = plan_of(user)
    if plan.credits_per_month is not None:
        return max(0, plan.credits_per_month - credits_used(db, user)) // QUESTION_CREDITS
    return max(0, plan.questions_per_day - count_used(db, user, "question", start_of_today()))


# Kitni wikis bachi hain is mahine. Automatic wiki bhi isi se poochti hai ki likhni hai ya nahi.
def wikis_left(db: Session, user: User) -> int:
    plan = plan_of(user)
    if plan.credits_per_month is not None:
        return max(0, plan.credits_per_month - credits_used(db, user)) // WIKI_CREDITS
    return max(0, plan.wikis_per_month - count_used(db, user, "wiki", start_of_month()))


# Model ko call karne se pehle dekhta hai ki sawaal bacha hai ya nahi. Khatam ho toh 429 error,
# jisme likha hota hai ki limit kab wapas milegi.
def check_question_quota(db: Session, user: User) -> None:
    if questions_left(db, user) > 0:
        return
    plan = plan_of(user)
    raise HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        f"You've used this month's {plan.credits_per_month:,} credits. "
        "They renew on the 1st, midnight UTC."
        if plan.credits_per_month is not None
        else f"You've used today's {plan.questions_per_day} questions. "
        "The limit resets at midnight UTC.",
    )


# Nayi wiki likhne se pehle wahi check: is mahine ki wikis (ya credits) bachi hain ya nahi.
def check_wiki_quota(db: Session, user: User) -> None:
    if wikis_left(db, user) > 0:
        return
    plan = plan_of(user)
    raise HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        f"A wiki takes {WIKI_CREDITS} credits, and you have fewer left this month. "
        "They renew on the 1st, midnight UTC."
        if plan.credits_per_month is not None
        else f"You've used this month's {plan.wikis_per_month} wikis. "
        "The limit resets on the 1st, midnight UTC.",
    )


# Naya repo add karne se pehle: repos ki ginti aur total code dono plan ke andar hone chahiye. Jiske
# paas pehle se zyada repos hain uske repos rehte hain, bas naya nahi jud sakta.
def check_repository_quota(db: Session, user: User) -> None:
    plan = plan_of(user)
    count = db.scalar(select(func.count()).where(Repository.user_id == user.id))
    if count >= plan.repositories:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Your plan holds {plan.repositories} repositories and you have {count}. "
            f"Delete {count - plan.repositories + 1} to add another.",
        )
    if bytes_stored(db, user) >= plan.bytes_stored:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Your repositories fill the {plan.bytes_stored // 1_000_000} MB of code your plan "
            "stores. Delete one to add another.",
        )
