"""Pull requests: which files does one change?

GitHub is asked each time, so the answer is always current, and nothing is stored. The
browser already has the import graph, so it works out there what the changes could reach.
A pull request's title is written by strangers: it is only ever shown as text.
"""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Path

from app.deps import CurrentUser, DbSession
from app.github_client import GitHubError, RepoRef
from app.routes.repositories import GitHub, get_owned_repository
from app.schemas import PullFileOut, PullOut, PullSummaryOut

router = APIRouter(prefix="/repositories/{repository_id}/pulls", tags=["pull requests"])

Number = Annotated[int, Path(ge=1, le=10_000_000)]


# GitHub ke pull request se woh cheezein nikaalta hai jo list aur detail dono mein lagti hain.
# Account delete ho chuka ho toh GitHub `user` null bhejta hai, aur "ghost" dikhata hai.
def _summary(pull: dict) -> dict:
    return {
        "number": pull["number"],
        "title": pull["title"],
        "author": (pull.get("user") or {}).get("login", "ghost"),
        "draft": bool(pull.get("draft")),
        "created_at": pull["created_at"],
    }


# GET /api/repositories/{id}/pulls: khule pull requests ki list, taaki user link dhoondhe bina ek
# chun sake.
@router.get("", response_model=list[PullSummaryOut])
def list_pulls(repository_id: int, db: DbSession, user: CurrentUser, github: GitHub):
    repo = get_owned_repository(db, user, repository_id)
    try:
        pulls = github.list_pulls(RepoRef(repo.owner, repo.name))
    except GitHubError as exc:
        raise HTTPException(exc.status_code, exc.message) from None
    finally:
        github.close()
    return [_summary(pull) for pull in pulls]


# GET /api/repositories/{id}/pulls/{number}: ek pull request aur uski badli hui files. Browser sirf
# number bhejta hai; owner aur naam hamesha DB wale repo ke hote hain, isliye yahan se kisi aur repo
# tak nahi pahuncha ja sakta.
@router.get("/{number}", response_model=PullOut)
def get_pull(
    repository_id: int, number: Number, db: DbSession, user: CurrentUser, github: GitHub
) -> PullOut:
    repo = get_owned_repository(db, user, repository_id)
    ref = RepoRef(repo.owner, repo.name)
    try:
        pull = github.get_pull(ref, number)
        files = github.get_pull_files(ref, number)
    except GitHubError as exc:
        if exc.status_code == 404:
            message = f"{repo.full_name} has no pull request #{number}."
            raise HTTPException(404, message) from None
        raise HTTPException(exc.status_code, exc.message) from None
    finally:
        github.close()
    return PullOut(
        **_summary(pull),
        state="merged" if pull.get("merged") else pull["state"],
        html_url=pull["html_url"],
        changed_files=pull["changed_files"],
        additions=pull["additions"],
        deletions=pull["deletions"],
        files=[
            PullFileOut(
                path=file["filename"],
                previous_path=file.get("previous_filename"),
                status=file["status"],
                additions=file["additions"],
                deletions=file["deletions"],
            )
            for file in files
        ],
    )
