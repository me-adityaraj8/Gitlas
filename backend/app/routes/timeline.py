"""Time travel: the moments of a repository's past, and the import graph at each one."""

from fastapi import APIRouter, BackgroundTasks, HTTPException, status
from sqlalchemy import select

from app.code_graph import file_role
from app.deps import CurrentUser, DbSession
from app.github_client import GitHubError, RepoRef
from app.jobs import fail_cut_off_jobs, job_deadline
from app.models import Snapshot
from app.routes.conversations import require_ready
from app.routes.repositories import GitHub, get_owned_repository
from app.schemas import GraphFileOut, MomentOut, TimelineOut
from app.timeline import fill_timeline, pick_moments, start_timeline

router = APIRouter(prefix="/repositories/{repository_id}/timeline", tags=["time travel"])


# Repo ke saare moments, purane pehle. Graphs saath nahi bhejta (woh bade hote hain), sirf naam,
# tareekh aur status; isliye page ise baar baar pooch sakta hai.
def _timeline(db: DbSession, repository_id: int) -> TimelineOut:
    rows = db.execute(
        select(Snapshot.id, Snapshot.label, Snapshot.date, Snapshot.status)
        .where(Snapshot.repository_id == repository_id)
        .order_by(Snapshot.date)
    ).all()
    return TimelineOut(
        running=any(row.status == "waiting" for row in rows),
        moments=[MomentOut.model_validate(row, from_attributes=True) for row in rows],
    )


# GET /api/repositories/{id}/timeline: slider ke stops aur kaam kahan tak pahuncha. Kaam chalte waqt
# page isi ko poll karta hai.
@router.get("", response_model=TimelineOut)
def get_timeline(repository_id: int, db: DbSession, user: CurrentUser) -> TimelineOut:
    fail_cut_off_jobs(db)
    get_owned_repository(db, user, repository_id)
    return _timeline(db, repository_id)


# POST /api/repositories/{id}/timeline: moments chunke background mein unke graph banana shuru karta
# hai. Dobara bulane pe sirf woh bante hain jo fail hue the ya abhi bane nahi.
@router.post("", response_model=TimelineOut, status_code=status.HTTP_202_ACCEPTED)
def record_timeline(
    repository_id: int,
    db: DbSession,
    user: CurrentUser,
    github: GitHub,
    background: BackgroundTasks,
) -> TimelineOut:
    """Start recording in the background. Poll GET .../timeline to follow it."""
    repo = get_owned_repository(db, user, repository_id)
    require_ready(repo)
    try:
        moments = pick_moments(
            github, RepoRef(repo.owner, repo.name), repo.default_branch, repo.indexed_at
        )
    except GitHubError as exc:
        github.close()
        raise HTTPException(exc.status_code, exc.message) from None
    if start_timeline(db, repository_id, moments):
        background.add_task(fill_timeline, repository_id, github, job_deadline())
    else:
        github.close()
    return _timeline(db, repository_id)


# GET /api/repositories/{id}/timeline/{moment_id}: us moment ka import graph, Map wale graph jaisa
# hi. Moment kabhi badalta nahi, isliye browser ise ek hi baar maangta hai.
@router.get("/{moment_id}", response_model=list[GraphFileOut])
def get_moment(repository_id: int, moment_id: int, db: DbSession, user: CurrentUser):
    get_owned_repository(db, user, repository_id)
    snapshot = db.get(Snapshot, moment_id)
    if snapshot is None or snapshot.repository_id != repository_id or snapshot.status != "ready":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "There is no such moment.")
    return [
        GraphFileOut(path=path, role=file_role(path), imports=imports)
        for path, imports in sorted(snapshot.imports.items())
    ]
