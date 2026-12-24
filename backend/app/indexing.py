"""The indexing job: GitHub repository in, searchable files and chunks out.

Runs in the background after a repository is added (FastAPI BackgroundTasks).
Progress is written to the repository row as it goes, so the frontend can poll
it. Stages:

  fetching     metadata, the commit to index, the list of files
  downloading  one tarball of the whole commit, read in memory
  processing   decode, redact secrets, chunk, find imports, store

The repository is ready to use after that. Turning its chunks into vectors for
semantic search depends on an outside service with small free limits, so it is a job
of its own (embed_repository) that runs afterwards; until it is done, keyword search
answers.

Repository code is only ever read as text. Nothing from it is executed.
"""

import logging
import threading
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

from sqlalchemy import bindparam, delete, func, select, update
from sqlalchemy.orm import Session

from app.chunking import chunk_file
from app.code_graph import PathIndex, extract_imports, is_example_path, is_test_path
from app.config import settings
from app.db import SessionLocal
from app.embeddings import Embedder, EmbeddingError, document_text, make_batches
from app.file_filter import classify_path, decode_source, redact_secrets
from app.github_client import GitHubClient, GitHubError, RepoRef, TreeEntry, read_tarball
from app.insights import IndexedFile, compute_insights, github_details
from app.models import Chunk, RepoFile, Repository, User
from app.plans import Plan, plan_of

logger = logging.getLogger("gitlas.indexing")

PROGRESS_EVERY = 25  # files between progress updates
embedding_turn = threading.Lock()  # one repository at a time: they share one small limit
OVER_LIMITS = "left out, very large repository"  # why a file was skipped


class IndexingError(Exception):
    """A problem with the repository itself. The message is shown to the user."""


class RepositoryGone(Exception):
    """The repository was deleted while it was being indexed."""


# Indexing job ka entry point, jo repo add hone ke baad background mein chalta hai. Kabhi exception
# bahar nahi phenkta: har failure repo ki row pe "failed" aur saaf message ke saath likh deta hai,
# taaki frontend dikha sake.
def index_repository(repository_id: int, github: GitHubClient) -> None:
    """Index one repository. Never raises: failures are recorded on the repository row."""
    with SessionLocal() as db:
        try:
            _run(db, repository_id, github)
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


# File kitni zaroori hai, uska order: pehle asli code, phir examples aur docs, aakhir mein tests,
# aur har group mein upar wale folders pehle. Bahut bade repo mein limit aa jaaye toh bhi kaam ka
# code na chhoote.
def _importance(path: str) -> tuple:
    return is_test_path(path), is_example_path(path), path.count("/"), path


# Paths aur sizes dekh ke chunta hai ki kaunsi files index hongi, user ke plan ki limits ke
# andar. Saath mein batata hai ki baaki kyun chhodi gayi.
def _select_files(entries: list[TreeEntry], plan: Plan) -> tuple[dict[str, str], Counter[str]]:
    """The files to index (path -> language), and how many were skipped for each reason."""
    skipped: Counter[str] = Counter()
    eligible = []
    for entry in entries:
        decision = classify_path(entry.path, entry.size, settings.max_file_bytes)
        if decision.eligible:
            eligible.append((entry, decision.language))
        else:
            skipped[decision.reason] += 1
    # The most useful files first, so the limits keep the core of the project.
    eligible.sort(key=lambda item: _importance(item[0].path))
    selected: dict[str, str] = {}
    total_bytes = 0
    for entry, language in eligible:
        if (
            len(selected) >= plan.files_per_repository
            or total_bytes + entry.size > plan.bytes_per_repository
        ):
            skipped[OVER_LIMITS] += 1
            continue
        selected[entry.path] = language
        total_bytes += entry.size
    return selected, skipped


# Contributors laata hai, par na milein toh khaali list. GitHub bahut bade repos ke liye mana kar
# deta hai, aur sirf is wajah se indexing nahi rukni chahiye.
def _contributors(github: GitHubClient, ref: RepoRef) -> list[dict]:
    try:
        return github.get_contributors(ref)
    except GitHubError as exc:
        logger.warning("No contributors for %s: %s", ref.full_name, exc)
        return []


# Is repo ke jo chunks pehle embed ho chuke hain (kisi bhi user ke liye), unke vectors deta hai.
# Same code ka vector same hota hai, isliye re-index karne ya doosre user ke wahi repo add karne pe
# dobara kuch banana nahi padta.
def _known_vectors(db: Session, repo: Repository) -> dict[str, list[float]]:
    """Vectors already made for this repository's code, by the text that was embedded."""
    rows = db.execute(
        select(Chunk.path, Chunk.symbol, Chunk.content, Chunk.embedding)
        .join(Repository, Repository.id == Chunk.repository_id)
        .where(
            Repository.owner == repo.owner,
            Repository.name == repo.name,
            Chunk.embedding.is_not(None),
        )
    ).all()
    return {document_text(row.path, row.symbol, row.content): row.embedding for row in rows}


# Indexing ke saare steps ek ke baad ek: GitHub se file list, kaunsi files rakhni hain, tarball
# download, phir decode + secrets hatao + chunks banao. Poori pipeline samajhni ho toh yahi
# function padho.
def _run(db: Session, repository_id: int, github: GitHubClient) -> None:
    repo = _set_stage(db, repository_id, "fetching", status="indexing", error=None, warning=None)
    ref = RepoRef(repo.owner, repo.name)
    plan = plan_of(db.get(User, repo.user_id))

    # 1. Metadata and the commit to index.
    metadata = github.get_repo(ref)
    if metadata.get("size") == 0:
        raise IndexingError("This repository is empty.")
    branch = metadata.get("default_branch") or repo.default_branch
    commit_sha = github.get_branch_head(ref, branch)

    # 2. The file list, the snapshot and the rest, all at once: waiting for GitHub is most of
    # the time indexing takes.
    with ThreadPoolExecutor() as pool:
        languages = pool.submit(github.get_languages, ref)
        contributors = pool.submit(_contributors, github, ref)
        download = pool.submit(github.download_tarball, ref, commit_sha, settings.max_tarball_bytes)
        entries, truncated = github.get_tree(ref, commit_sha)
        if truncated:
            raise IndexingError(
                "This repository has too many files: GitHub returned only part of the list."
            )
        selected, skipped = _select_files(entries, plan)
        if not selected:
            raise IndexingError("No supported source files were found in this repository.")
        _set_stage(
            db,
            repository_id,
            "downloading",
            description=metadata.get("description"),
            stars=metadata.get("stargazers_count", 0),
            default_branch=branch,
            languages=languages.result(),
            files_total=len(entries),
            warning="This is a very large repository, so Gitlas is indexing its "
            f"{len(selected):,} most important files."
            if skipped[OVER_LIMITS]
            else None,
        )
        tarball = download.result()

    # 3. Read the selected files out of the snapshot.
    raw_files = read_tarball(tarball, set(selected), settings.max_file_bytes)
    del tarball  # free the memory before processing

    # 4. Decode, redact, chunk and store. Old data from a previous run is replaced.
    repo = _set_stage(db, repository_id, "processing", files_indexed=0, chunks_total=0)
    vectors = _known_vectors(db, repo)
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
    chunk_count = embedded_count = 0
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
            symbol = piece.symbol[:300] if piece.symbol else None
            vector = vectors.get(document_text(path, symbol, piece.content))
            db.add(
                Chunk(
                    repository_id=repository_id,
                    file_id=file.id,
                    path=path,
                    language=language,
                    symbol=symbol,
                    kind=piece.kind,
                    start_line=piece.start_line,
                    end_line=piece.end_line,
                    content=piece.content,
                    embedding=vector,
                )
            )
            chunk_count += 1
            embedded_count += vector is not None
        indexed.append(IndexedFile(path, language, line_count, text))
        if number % PROGRESS_EVERY == 0:
            repo = _load(db, repository_id)
            repo.files_indexed = number
            repo.chunks_total = chunk_count
            db.commit()

    insights = compute_insights([entry.path for entry in entries], indexed, skipped)
    over_limits = skipped[OVER_LIMITS]
    _set_stage(
        db,
        repository_id,
        None,
        status="ready",
        files_indexed=len(indexed),
        files_skipped=len(entries) - len(indexed),
        chunks_total=chunk_count,
        chunks_embedded=embedded_count,
        commit_sha=commit_sha,
        insights={**insights, "github": github_details(metadata, contributors.result())},
        indexed_at=datetime.now(UTC),
        warning=f"This repository is very large: its {len(indexed):,} main files were indexed, "
        f"{over_limits:,} others were left out."
        if over_limits
        else None,
    )


# embed_repository ko alag daemon thread mein chalata hai. Yeh kaam ghanton chal sakta hai, aur
# server band ya restart hote waqt BackgroundTasks ke poore hone ka wait karta hai; daemon thread ka
# nahi karta. Warna ek bada repo add karne se poora app restart pe atak jaata.
def start_embedding(repository_id: int, embedder: Embedder) -> None:
    """Run embed_repository in a thread that never keeps the server from stopping."""
    threading.Thread(target=embed_repository, args=(repository_id, embedder), daemon=True).start()


# Repo ready hone ke baad alag se chunks ke vectors banata hai, taaki semantic search chale. Voyage
# ki free limit chhoti hai, isliye user ko iska wait nahi karwate. Fail ho toh sirf log karta hai:
# jitne vectors ban gaye woh kaam aate hain, baaki ke liye keyword search hai.
def embed_repository(repository_id: int, embedder: Embedder) -> None:
    """Make the vectors a ready repository still lacks. Never raises."""
    with embedding_turn, SessionLocal() as db:
        try:
            _embed_chunks(db, repository_id, embedder)
        except EmbeddingError as exc:
            logger.warning("Embedding repository %s stopped: %s", repository_id, exc)
        except Exception:
            logger.exception("Embedding repository %s failed", repository_id)


# Jin chunks ka vector abhi nahi bana, unke batches banake Voyage se embeddings laata hai aur DB
# mein ek saath update karta hai. Beech mein repo delete ya re-index ho jaaye toh ruk jaata hai,
# kyunki purane chunks ab rahe hi nahi.
def _embed_chunks(db: Session, repository_id: int, embedder: Embedder) -> None:
    # Ready repo ka indexed_at deta hai, warna None. Har batch se pehle isi se pata chalta hai ki
    # chunks abhi bhi wahi hain.
    def index_version() -> datetime | None:
        return db.scalar(
            select(Repository.indexed_at).where(
                Repository.id == repository_id, Repository.status == "ready"
            )
        )

    version = index_version()
    rows = db.execute(
        select(Chunk.id, Chunk.path, Chunk.symbol, Chunk.content)
        .where(Chunk.repository_id == repository_id, Chunk.embedding.is_(None))
        .order_by(Chunk.id)
    ).all()
    texts = [document_text(row.path, row.symbol, row.content) for row in rows]
    chunks = Chunk.__table__
    save = (
        update(chunks)
        .where(chunks.c.id == bindparam("chunk_id"))
        .values(embedding=bindparam("vector"))
    )
    for batch in make_batches(texts, settings.embedding_batch_tokens):
        if version is None or index_version() != version:
            return
        vectors = embedder.embed([texts[i] for i in batch], input_type="document")
        db.execute(
            save,
            [
                {"chunk_id": rows[i].id, "vector": vector}
                for i, vector in zip(batch, vectors, strict=True)
            ],
        )
        db.execute(
            update(Repository)
            .where(Repository.id == repository_id)
            .values(chunks_embedded=Repository.chunks_embedded + len(batch))
        )
        db.commit()


# Server start pe chalta hai: jo indexing jobs pichhle process ke band hone se adhoore reh gaye,
# unhe "failed" mark karta hai, taaki user re-index kar sake. `idle_seconds` diya ho toh sirf woh
# jobs, jinmein itni der se kuch nahi badla.
def recover_interrupted_jobs(db: Session, idle_seconds: int = 0) -> int:
    """Mark jobs left running by a server that stopped as failed. With `idle_seconds`, only
    those that haven't changed for that long: another copy of the server may run the rest."""
    jobs = update(Repository).where(Repository.status.in_(["queued", "indexing"]))
    if idle_seconds:
        jobs = jobs.where(Repository.updated_at < func.now() - timedelta(seconds=idle_seconds))
    result = db.execute(
        jobs.values(
            status="failed",
            stage=None,
            error="Indexing was interrupted by a server restart. Re-index to try again.",
        )
    )
    db.commit()
    return result.rowcount
