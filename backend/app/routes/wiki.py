"""Repository wikis: write one, read your own, and read anyone's without signing in.

Wikis only describe public GitHub repositories (private ones can't be added), so a
ready wiki is public, like a page on a docs site: GET /api/wikis/{owner}/{name}
needs no account. Everything else a user has (notes, conversations) stays private, and
so does what they added: only a few examples are ever listed.

The public endpoint is built to be fast: the whole wiki comes in one response, so
the app switches pages without another request; it is compressed (GZip, in
main.py) and carries an ETag, so a browser that already has it gets a 304.
"""

from typing import Annotated

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    HTTPException,
    Path,
    Request,
    Response,
    status,
)
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.deps import CurrentUser, DbSession
from app.embeddings import Embedder
from app.jobs import fail_cut_off_jobs, job_deadline
from app.llm import LLM
from app.models import Repository, Wiki, WikiPage
from app.providers import get_embedder, get_llm
from app.routes.conversations import require_llm, require_ready
from app.routes.repositories import get_owned_repository
from app.schemas import WikiOut, WikiPageOut, WikiRepositoryOut, WikiSummaryOut
from app.wiki import WRITING, start_wiki, write_wiki

router = APIRouter(tags=["wiki"])

LLMDep = Annotated[LLM | None, Depends(get_llm)]
EmbedderDep = Annotated[Embedder | None, Depends(get_embedder)]
# GitHub's own rules for owner and repository names.
Owner = Annotated[str, Path(pattern=r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$")]
Name = Annotated[str, Path(pattern=r"^[A-Za-z0-9._-]{1,100}$")]
# The wikis listed on the landing page (lowercase). Chosen by us: a list of everyone's wikis
# would show visitors what other people are looking at.
EXAMPLES = ("pallets/flask", "electron/electron", "qdrant/qdrant", "pallets/itsdangerous")


# Wiki aur uske pages (position ke order mein) ko API response mein badalta hai, aur batata hai ki
# wiki purane commit ki hai (outdated) ya nahi.
def wiki_out(db: Session, wiki: Wiki, repo: Repository) -> WikiOut:
    pages = db.scalars(
        select(WikiPage).where(WikiPage.wiki_id == wiki.id).order_by(WikiPage.position)
    )
    return WikiOut(
        repository=WikiRepositoryOut.model_validate(repo),
        commit_sha=wiki.commit_sha,
        status=wiki.status,
        error=wiki.error,
        model=wiki.model,
        input_tokens=wiki.input_tokens,
        output_tokens=wiki.output_tokens,
        created_at=wiki.created_at,
        updated_at=wiki.updated_at,
        finished_at=wiki.finished_at,
        outdated=wiki.commit_sha != repo.commit_sha,
        pages=[WikiPageOut.model_validate(page) for page in pages],
    )


# GET /api/repositories/{id}/wiki: apne repo ki wiki, kisi bhi status mein. Wiki likhte waqt Wiki
# tab isi ko poll karke pages bharte dikhata hai.
@router.get("/repositories/{repository_id}/wiki", response_model=WikiOut)
def get_wiki(repository_id: int, db: DbSession, user: CurrentUser) -> WikiOut:
    fail_cut_off_jobs(db)
    repo = get_owned_repository(db, user, repository_id)
    wiki = db.scalar(select(Wiki).where(Wiki.repository_id == repo.id))
    if wiki is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This repository has no wiki yet.")
    return wiki_out(db, wiki, repo)


# POST /api/repositories/{id}/wiki: wiki background mein likhna shuru karta hai. Pehle se likhi ja
# rahi ho ya isi commit pe poori ho toh 409; kuch pages fail hue hon toh sirf woh dobara likhe jaate
# hain.
@router.post(
    "/repositories/{repository_id}/wiki",
    response_model=WikiOut,
    status_code=status.HTTP_202_ACCEPTED,
)
def create_wiki(
    repository_id: int,
    db: DbSession,
    user: CurrentUser,
    llm: LLMDep,
    embedder: EmbedderDep,
    background: BackgroundTasks,
) -> WikiOut:
    """Start writing the wiki in the background. Poll GET .../wiki to follow it."""
    repo = get_owned_repository(db, user, repository_id)
    llm = require_llm(llm)
    require_ready(repo)
    wiki = db.scalar(select(Wiki).where(Wiki.repository_id == repo.id))
    if wiki is not None and wiki.status in WRITING:
        raise HTTPException(status.HTTP_409_CONFLICT, "The wiki is already being written.")
    if wiki is not None and wiki.status == "ready" and wiki.commit_sha == repo.commit_sha:
        # There is something left to write only if a page failed (a free tier may have refused it).
        failed = db.scalar(
            select(func.count())
            .select_from(WikiPage)
            .where(WikiPage.wiki_id == wiki.id, WikiPage.status == "failed")
        )
        if not failed:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "The wiki already describes the indexed commit. Re-index to write it again.",
            )
    wiki = start_wiki(db, repo)
    background.add_task(write_wiki, repo.id, llm, embedder, job_deadline())
    return wiki_out(db, wiki, repo)


# GET /api/wikis: landing page ke example wikis. Sirf EXAMPLES wale repos aate hain, kyunki sabki
# wikis dikhane se pata chal jaata ki log kaunse repos dekh rahe hain. Ek repo kai users ne add kiya
# ho toh bhi ek hi baar dikhta hai.
@router.get("/wikis", response_model=list[WikiSummaryOut])
def list_example_wikis(db: DbSession) -> list[WikiSummaryOut]:
    """The example wikis that are ready, in the order of EXAMPLES. Public."""
    page_count = (
        select(func.count())
        .where(WikiPage.wiki_id == Wiki.id, WikiPage.status == "ready")
        .scalar_subquery()
    )
    full_name = func.lower(Repository.owner + "/" + Repository.name)
    rows = db.execute(
        select(Wiki, Repository, page_count)
        .join(Repository, Repository.id == Wiki.repository_id)
        .where(Wiki.status == "ready", full_name.in_(EXAMPLES))
        .order_by(Wiki.finished_at)
    ).all()
    newest = {  # several users may have the same repository: the last one, the newest, stays
        repo.full_name.lower(): WikiSummaryOut(
            owner=repo.owner,
            name=repo.name,
            full_name=repo.full_name,
            description=repo.description,
            stars=repo.stars,
            pages=pages,
            finished_at=wiki.finished_at,
        )
        for wiki, repo, pages in rows
    }
    return [newest[name] for name in EXAMPLES if name in newest]


# GET /api/wikis/{owner}/{name}: bina sign in kisi repo ki wiki. Poori wiki ek response mein aati
# hai, ETag ke saath, taaki browser ke paas same copy ho toh khaali 304 mile. Isi se wiki itni tez
# khulti hai.
@router.get("/wikis/{owner}/{name}", response_model=WikiOut)
def get_public_wiki(
    owner: Owner, name: Name, request: Request, response: Response, db: DbSession
) -> WikiOut | Response:
    """The newest ready wiki of a GitHub repository, or the one being written. Public."""
    rows = db.execute(
        select(Wiki, Repository)
        .join(Repository, Repository.id == Wiki.repository_id)
        .where(
            func.lower(Repository.owner) == owner.lower(),
            func.lower(Repository.name) == name.lower(),
            Wiki.status != "failed",
        )
        .order_by(Wiki.updated_at.desc())
    ).all()
    ready = [row for row in rows if row.Wiki.status == "ready"]
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"There's no wiki for {owner}/{name} yet.")
    wiki, repo = ready[0] if ready else rows[0]

    # The ETag changes whenever the wiki does. A browser that sends it back in
    # If-None-Match gets an empty 304 and reuses its copy.
    etag = f'"wiki-{wiki.id}-{int(wiki.updated_at.timestamp() * 1000)}"'
    headers = {
        "ETag": etag,
        # A finished wiki can be cached for a minute, then revalidated in the background.
        # One being written changes every few seconds, so it isn't cached.
        "Cache-Control": "public, max-age=60, stale-while-revalidate=600"
        if wiki.status == "ready"
        else "no-cache",
    }
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)
    response.headers.update(headers)
    return wiki_out(db, wiki, repo)
