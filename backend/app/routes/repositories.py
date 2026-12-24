"""Repositories: add one (which starts indexing), list, inspect, re-index, delete.

Every route works only on the signed-in user's own repositories. Someone else's
repository id answers 404, exactly like an id that doesn't exist.
"""

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select

from app.code_graph import IMPORT_LANGUAGES, file_role, graph_summary
from app.config import settings
from app.deps import CurrentUser, DbSession
from app.embeddings import Embedder
from app.github_client import GitHubClient, GitHubError, InvalidRepoUrl, parse_repo_url
from app.indexing import embed_repository, index_repository, start_embedding
from app.jobs import fail_cut_off_jobs, job_deadline
from app.llm import LLM
from app.models import RepoFile, Repository, User, Wiki
from app.providers import get_embedder, get_github_client, get_llm
from app.schemas import (
    ArchitectureOut,
    FileContentOut,
    FileOut,
    GraphOut,
    NotesIn,
    RepositoryDetailOut,
    RepositoryIn,
    RepositoryOut,
)
from app.wiki import WRITING, write_wiki_after_indexing

router = APIRouter(prefix="/repositories", tags=["repositories"])

GitHub = Annotated[GitHubClient, Depends(get_github_client)]
EmbedderDep = Annotated[Embedder | None, Depends(get_embedder)]
LLMDep = Annotated[LLM | None, Depends(get_llm)]
ACTIVE = ("queued", "indexing")


# Repo laata hai aur check karta hai ki isi user ka hai. Kisi aur ka id ho toh bhi 404, bilkul na-
# maujood repo jaisa, taaki users ka data alag rahe. Lagbhag har route isse shuru hota hai.
def get_owned_repository(db: DbSession, user: User, repository_id: int) -> Repository:
    repo = db.get(Repository, repository_id)
    if repo is None or repo.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Repository not found.")
    return repo


# Background jobs queue karta hai: pehle indexing, phir wiki (model key ho aur WIKI_AUTO on ho), aur
# aakhir mein embeddings, kyunki woh sabse dheere hain. Background tasks ek ke baad ek chalte hain,
# isliye har job ko pichhle ka kaam poora milta hai. Time limit wale host (Vercel) pe alag thread
# jawab ke baad ruk jaata hai, isliye wahan embeddings bhi isi line mein bante hain.
def _index(background: BackgroundTasks, repo_id: int, github, embedder, llm) -> None:
    """Queue the jobs, which run one after another: indexing, the wiki (when there is a model
    key and WIKI_AUTO is on), then the embeddings, last because they take the longest."""
    background.add_task(index_repository, repo_id, github)
    if llm is not None and settings.wiki_auto:
        background.add_task(write_wiki_after_indexing, repo_id, llm, embedder, job_deadline())
    if embedder is not None:
        embed = embed_repository if settings.job_seconds else start_embedding
        background.add_task(embed, repo_id, embedder)


# Ek user ka ek waqt pe ek hi repo index ho sakta hai; doosra chal raha ho toh 409. Isse ek user
# server ko bhar nahi deta.
def _check_no_active_job(db: DbSession, user: User) -> None:
    fail_cut_off_jobs(db)
    active = db.scalar(
        select(Repository).where(Repository.user_id == user.id, Repository.status.in_(ACTIVE))
    )
    if active is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"{active.full_name} is still being indexed. Wait for it to finish first.",
        )


# POST /api/repositories: URL check, user ki repo limit, chal rahe job ki jaanch, GitHub pe repo hai
# ya nahi, duplicate check, phir row banake indexing background mein shuru. 202 ka matlab: kaam
# shuru hua, abhi poora nahi.
@router.post("", response_model=RepositoryOut, status_code=status.HTTP_202_ACCEPTED)
def add_repository(
    body: RepositoryIn,
    db: DbSession,
    user: CurrentUser,
    github: GitHub,
    embedder: EmbedderDep,
    llm: LLMDep,
    background: BackgroundTasks,
) -> Repository:
    try:
        ref = parse_repo_url(body.url)
    except InvalidRepoUrl as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from None

    count = db.scalar(select(func.count()).where(Repository.user_id == user.id))
    if count >= settings.max_repos_per_user:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"You can add up to {settings.max_repos_per_user} repositories. Delete one first.",
        )
    _check_no_active_job(db, user)

    # Look the repository up now, so a typo or private repository fails immediately.
    try:
        metadata = github.get_repo(ref)
    except GitHubError as exc:
        github.close()
        raise HTTPException(exc.status_code, exc.message) from None
    owner, name = metadata["full_name"].split("/", 1)  # GitHub's exact capitalization

    duplicate = db.scalar(
        select(Repository).where(
            Repository.user_id == user.id, Repository.owner == owner, Repository.name == name
        )
    )
    if duplicate is not None:
        github.close()
        raise HTTPException(status.HTTP_409_CONFLICT, f"You've already added {owner}/{name}.")

    repo = Repository(
        user_id=user.id,
        owner=owner,
        name=name,
        description=metadata.get("description"),
        html_url=metadata.get("html_url") or f"https://github.com/{owner}/{name}",
        default_branch=metadata.get("default_branch") or "main",
        stars=metadata.get("stargazers_count", 0),
        languages={},
        status="queued",
    )
    db.add(repo)
    db.commit()
    _index(background, repo.id, github, embedder, llm)
    return repo


# GET /api/repositories: user ke saare repos, naye pehle. Dashboard isi se banta hai.
@router.get("", response_model=list[RepositoryOut])
def list_repositories(db: DbSession, user: CurrentUser) -> list[Repository]:
    fail_cut_off_jobs(db)
    return list(
        db.scalars(
            select(Repository)
            .where(Repository.user_id == user.id)
            .order_by(Repository.created_at.desc())
        )
    )


# GET /api/repositories/{id}: ek repo ki poori details (status, progress, insights). Indexing ke
# time frontend ise baar baar poll karta hai.
@router.get("/{repository_id}", response_model=RepositoryDetailOut)
def get_repository(repository_id: int, db: DbSession, user: CurrentUser) -> Repository:
    fail_cut_off_jobs(db)
    return get_owned_repository(db, user, repository_id)


# POST /api/repositories/{id}/reindex: repo ko latest commit pe dobara index karta hai. Indexing ya
# wiki already chal rahi ho toh 409, taaki do jobs ek doosre ka data na bigaadein.
@router.post("/{repository_id}/reindex", response_model=RepositoryOut, status_code=202)
def reindex_repository(
    repository_id: int,
    db: DbSession,
    user: CurrentUser,
    github: GitHub,
    embedder: EmbedderDep,
    llm: LLMDep,
    background: BackgroundTasks,
) -> Repository:
    repo = get_owned_repository(db, user, repository_id)
    if repo.status in ACTIVE:
        github.close()
        raise HTTPException(status.HTTP_409_CONFLICT, "This repository is already being indexed.")
    wiki_status = db.scalar(select(Wiki.status).where(Wiki.repository_id == repo.id))
    if wiki_status in WRITING:
        github.close()
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Its wiki is being written. Re-index when it's done."
        )
    _check_no_active_job(db, user)
    repo.status, repo.stage, repo.error, repo.warning = "queued", None, None, None
    db.commit()
    _index(background, repo.id, github, embedder, llm)
    return repo


# DELETE /api/repositories/{id}: repo mita deta hai; files, chunks, conversations, guide aur wiki
# CASCADE se apne aap chale jaate hain.
@router.delete("/{repository_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_repository(repository_id: int, db: DbSession, user: CurrentUser) -> Response:
    repo = get_owned_repository(db, user, repository_id)
    db.delete(repo)  # files, chunks, conversations, guide and wiki go with it (CASCADE)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# PUT /api/repositories/{id}/notes: repo pe user ke personal notes save karta hai.
@router.put("/{repository_id}/notes", response_model=RepositoryDetailOut)
def save_notes(repository_id: int, body: NotesIn, db: DbSession, user: CurrentUser):
    repo = get_owned_repository(db, user, repository_id)
    repo.notes = body.notes
    db.commit()
    return repo


# ---------------------------------------------------------------- files


# GET /api/repositories/{id}/files: indexed files ki list (path, language, lines, size). File
# explorer ka tree isi se banta hai.
@router.get("/{repository_id}/files", response_model=list[FileOut])
def list_files(repository_id: int, db: DbSession, user: CurrentUser):
    get_owned_repository(db, user, repository_id)
    return db.execute(
        select(RepoFile.path, RepoFile.language, RepoFile.line_count, RepoFile.size_bytes)
        .where(RepoFile.repository_id == repository_id)
        .order_by(RepoFile.path)
    ).all()


# GET /api/repositories/{id}/files/content: ek file ka code, uske imports, kaun use import karta
# hai, aur GitHub link. Path sirf DB ke paths se compare hota hai, disk ko kabhi nahi chhuta, isliye
# path traversal ka khatra nahi.
@router.get("/{repository_id}/files/content", response_model=FileContentOut)
def get_file(
    repository_id: int,
    db: DbSession,
    user: CurrentUser,
    path: Annotated[str, Query(min_length=1, max_length=1000)],
) -> FileContentOut:
    repo = get_owned_repository(db, user, repository_id)
    # The path is only compared with stored paths; it never touches the filesystem.
    file = db.scalar(
        select(RepoFile).where(RepoFile.repository_id == repository_id, RepoFile.path == path)
    )
    if file is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File not found in this repository.")
    imported_by = db.scalars(
        select(RepoFile.path)
        .where(RepoFile.repository_id == repository_id, RepoFile.imports.contains([path]))
        .order_by(RepoFile.path)
    )
    return FileContentOut(
        path=file.path,
        language=file.language,
        line_count=file.line_count,
        size_bytes=file.size_bytes,
        content=file.content,
        imports=file.imports,
        imported_by=list(imported_by),
        packages=file.packages,
        github_url=f"{repo.html_url}/blob/{repo.commit_sha or repo.default_branch}/{file.path}",
    )


# GET /api/repositories/{id}/architecture: saved imports se architecture ke facts banata hai (most
# imported files, folder links, packages). Architecture page ka data yahi hai.
@router.get("/{repository_id}/architecture", response_model=ArchitectureOut)
def get_architecture(repository_id: int, db: DbSession, user: CurrentUser) -> ArchitectureOut:
    repo = get_owned_repository(db, user, repository_id)
    rows = db.execute(
        select(RepoFile.path, RepoFile.imports, RepoFile.packages).where(
            RepoFile.repository_id == repository_id
        )
    ).all()
    summary = graph_summary(
        {row.path: row.imports for row in rows}, {row.path: row.packages for row in rows}
    )
    folders = (repo.insights or {}).get("folders", [])
    return ArchitectureOut(folders=folders, **summary)


# GET /api/repositories/{id}/graph: Map page ke liye poora import graph ek hi response mein: har
# code file ka path, role aur woh kin files ko import karti hai. Browser isi se "kaun kise import
# karta hai" aur "kya badlega" (direct aur indirect) khud nikaal leta hai; har click pe request
# nahi jaati.
@router.get("/{repository_id}/graph", response_model=GraphOut)
def get_graph(repository_id: int, db: DbSession, user: CurrentUser) -> GraphOut:
    repo = get_owned_repository(db, user, repository_id)
    rows = db.execute(
        select(RepoFile.path, RepoFile.imports)
        .where(
            RepoFile.repository_id == repository_id,
            RepoFile.language.in_(IMPORT_LANGUAGES),
        )
        .order_by(RepoFile.path)
    ).all()
    files = [
        {"path": row.path, "role": file_role(row.path), "imports": row.imports} for row in rows
    ]
    return GraphOut(commit_sha=repo.commit_sha, files=files)
