"""The indexing job: GitHub repository in, searchable files and chunks out.

Runs in the background after a repository is added (FastAPI BackgroundTasks).
Progress is written to the repository row as it goes, so the frontend can poll
it. Stages:

  fetching     metadata, the commit to index, the list of files
  downloading  one tarball of the whole commit, read in memory
  processing   decode, redact secrets, chunk, find imports, store
  embedding    turn chunks into vectors for semantic search (if a key is set)

Repository code is only ever read as text. Nothing from it is executed.
"""

import logging
from collections import Counter
from datetime import UTC, datetime

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.chunking import chunk_file
from app.code_graph import PathIndex, extract_imports
from app.config import settings
from app.db import SessionLocal
from app.embeddings import Embedder, EmbeddingError, document_text, make_batches
from app.file_filter import classify_path, decode_source, redact_secrets
from app.github_client import GitHubClient, GitHubError, RepoRef, read_tarball
from app.insights import IndexedFile, compute_insights
from app.models import Chunk, RepoFile, Repository

logger = logging.getLogger("gitlas.indexing")

PROGRESS_EVERY = 25  # files between progress updates


class IndexingError(Exception):
    """A problem with the repository itself. The message is shown to the user."""


class RepositoryGone(Exception):
    """The repository was deleted while it was being indexed."""


# Indexing job ka entry point, jo repo add hone ke baad background mein chalta hai. Kabhi exception
# bahar nahi phenkta: har failure repo ki row pe "failed" aur saaf message ke saath likh deta hai,
# taaki frontend dikha sake.
def index_repository(
    repository_id: int, github: GitHubClient, embedder: Embedder | None = None
) -> None:
    """Index one repository. Never raises: failures are recorded on the repository row."""
    with SessionLocal() as db:
        try:
            _run(db, repository_id, github, embedder)
        except RepositoryGone:
            logger.info("Repository %s was deleted during indexing", repository_id)
        except (GitHubError, IndexingError) as exc:
            _fail(db, repository_id, getattr(exc, "message", None) or str(exc))
        except Exception:
            logger.exception("Indexing repository %s failed", repository_id)
            _fail(db, repository_id, "Indexing failed unexpectedly. Try re-indexing.")
        finally:
            github.close()


# Adhoore kaam ko rollback karke repo ko "failed" mark karta hai aur error message save karta hai.
def _fail(db: Session, repository_id: int, message: str) -> None:
    db.rollback()
    db.execute(
        update(Repository)
        .where(Repository.id == repository_id)
        .values(status="failed", stage=None, error=message)
    )
    db.commit()


# Repo ki row DB se dobara laata hai. Agar indexing ke beech user ne repo delete kar diya ho toh
# RepositoryGone uthata hai, taaki job chupchaap ruk jaaye.
def _load(db: Session, repository_id: int) -> Repository:
    repo = db.get(Repository, repository_id)
    if repo is None:
        raise RepositoryGone()
    return repo


# Repo ka current stage (fetching, downloading...) aur kuch aur values save karta hai. Frontend yahi
# row poll karke progress bar dikhata hai.
def _set_stage(db: Session, repository_id: int, stage: str, **values) -> Repository:
    repo = _load(db, repository_id)
    repo.stage = stage
    for key, value in values.items():
        setattr(repo, key, value)
    db.commit()
    return repo


# Indexing ke saare steps ek ke baad ek: GitHub se file list, kaunsi files rakhni hain, tarball
# download, decode + secrets hatao + chunks banao, aur aakhir mein embeddings. Poori pipeline
# samajhni ho toh yahi function padho.
def _run(db: Session, repository_id: int, github: GitHubClient, embedder: Embedder | None):
    repo = _set_stage(db, repository_id, "fetching", status="indexing", error=None, warning=None)
    ref = RepoRef(repo.owner, repo.name)
    warnings: list[str] = []

    # 1. Metadata, the commit to index, and the full list of files.
    metadata = github.get_repo(ref)
    if metadata.get("size") == 0:
        raise IndexingError("This repository is empty.")
    branch = metadata.get("default_branch") or repo.default_branch
    commit_sha = github.get_branch_head(ref, branch)
    languages = github.get_languages(ref)
    entries, truncated = github.get_tree(ref, commit_sha)
    if truncated:
        raise IndexingError(
            "This repository has too many files: GitHub returned only part of the list."
        )

    # 2. Decide which files to index, using only paths and sizes.
    skipped: Counter[str] = Counter()
    eligible = []
    for entry in entries:
        decision = classify_path(entry.path, entry.size, settings.max_file_bytes)
        if decision.eligible:
            eligible.append((entry, decision.language))
        else:
            skipped[decision.reason] += 1
    # Shallow paths first, so the limits keep the core of the project.
    eligible.sort(key=lambda item: (item[0].path.count("/"), item[0].path))
    selected: dict[str, str] = {}  # path -> language
    total_bytes = 0
    for entry, language in eligible:
        if (
            len(selected) >= settings.max_repo_files
            or total_bytes + entry.size > settings.max_total_bytes
        ):
            skipped["over Gitlas's size limits"] += 1
            continue
        selected[entry.path] = language
        total_bytes += entry.size
    if not selected:
        raise IndexingError("No supported source files were found in this repository.")
    if skipped["over Gitlas's size limits"]:
        warnings.append(
            f"Only the first {len(selected)} files were indexed; the rest are over the limits."
        )

    _set_stage(
        db,
        repository_id,
        "downloading",
        description=metadata.get("description"),
        stars=metadata.get("stargazers_count", 0),
        default_branch=branch,
        languages=languages,
        files_total=len(entries),
    )

    # 3. Download the snapshot once and read the selected files out of it.
    tarball = github.download_tarball(ref, commit_sha, settings.max_tarball_bytes)
    raw_files = read_tarball(tarball, set(selected), settings.max_file_bytes)
    del tarball  # free the memory before processing

    # 4. Decode, redact, chunk and store. Old data from a previous run is replaced.
    repo = _set_stage(db, repository_id, "processing", files_indexed=0, chunks_total=0)
    db.execute(delete(RepoFile).where(RepoFile.repository_id == repository_id))
    db.commit()

    texts: dict[str, str] = {}
    for path in sorted(raw_files):
        text = decode_source(raw_files[path])
        if text is None:
            skipped["binary, minified or not UTF-8"] += 1
            continue
        texts[path], _ = redact_secrets(text)
    unreadable = len(set(selected) - set(raw_files))
    if unreadable:
        skipped["unreadable in the download"] += unreadable

    index = PathIndex(set(texts))
    indexed: list[IndexedFile] = []
    chunk_count = 0
    for number, (path, text) in enumerate(texts.items(), start=1):
        language = selected[path]
        line_count = len(text.splitlines())
        imports = extract_imports(path, text, language, index)
        file = RepoFile(
            repository_id=repository_id,
            path=path,
            language=language,
            size_bytes=len(text.encode()),
            line_count=line_count,
            content=text,
            imports=imports.internal,
            packages=imports.packages,
        )
        db.add(file)
        db.flush()  # assigns file.id, which the chunks need
        for piece in chunk_file(text, language):
            db.add(
                Chunk(
                    repository_id=repository_id,
                    file_id=file.id,
                    path=path,
                    language=language,
                    symbol=piece.symbol[:300] if piece.symbol else None,
                    kind=piece.kind,
                    start_line=piece.start_line,
                    end_line=piece.end_line,
                    content=piece.content,
                )
            )
            chunk_count += 1
        indexed.append(IndexedFile(path, language, line_count, text))
        if number % PROGRESS_EVERY == 0:
            repo = _load(db, repository_id)
            repo.files_indexed = number
            repo.chunks_total = chunk_count
            db.commit()

    repo = _load(db, repository_id)
    repo.files_indexed = len(indexed)
    repo.files_skipped = len(entries) - len(indexed)
    repo.chunks_total = chunk_count
    repo.chunks_embedded = 0
    repo.commit_sha = commit_sha
    repo.insights = compute_insights([entry.path for entry in entries], indexed, skipped)
    db.commit()

    # 5. Embeddings for semantic search. Without them, keyword search still works.
    if embedder is None:
        warnings.append("Semantic search is off because no embeddings API key is set.")
    else:
        _set_stage(db, repository_id, "embedding")
        try:
            _embed_chunks(db, repository_id, embedder)
        except EmbeddingError as exc:
            db.rollback()
            warnings.append(f"Semantic search isn't available: {exc}")

    _set_stage(
        db,
        repository_id,
        None,
        status="ready",
        indexed_at=datetime.now(UTC),
        warning=" ".join(warnings) or None,
    )


# Jin chunks ka vector abhi nahi bana, unke batches banake Voyage se embeddings laata hai aur DB
# mein ek saath update karta hai. Semantic search inhi vectors pe chalta hai.
def _embed_chunks(db: Session, repository_id: int, embedder: Embedder) -> None:
    rows = db.execute(
        select(Chunk.id, Chunk.path, Chunk.symbol, Chunk.content)
        .where(Chunk.repository_id == repository_id, Chunk.embedding.is_(None))
        .order_by(Chunk.id)
    ).all()
    texts = [document_text(row.path, row.symbol, row.content) for row in rows]
    for batch in make_batches(texts, settings.embedding_batch_tokens):
        vectors = embedder.embed([texts[i] for i in batch], input_type="document")
        # Bulk UPDATE by primary key: one statement for the whole batch.
        db.execute(
            update(Chunk),
            [
                {"id": rows[i].id, "embedding": vector}
                for i, vector in zip(batch, vectors, strict=True)
            ],
        )
        repo = _load(db, repository_id)
        repo.chunks_embedded += len(batch)
        db.commit()


# Server start pe chalta hai: jo indexing jobs pichhle process ke band hone se adhoore reh gaye,
# unhe "failed" mark karta hai, taaki user re-index kar sake.
def recover_interrupted_jobs(db: Session) -> int:
    """Mark jobs left running by a previous server process as failed (run at startup)."""
    result = db.execute(
        update(Repository)
        .where(Repository.status.in_(["queued", "indexing"]))
        .values(
            status="failed",
            stage=None,
            error="Indexing was interrupted by a server restart. Re-index to try again.",
        )
    )
    db.commit()
    return result.rowcount
