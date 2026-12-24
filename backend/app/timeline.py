"""Time travel: what a repository's import graph looked like at moments of its past.

  1. pick_moments    a few releases spread over its life; dates, if it has too few releases
  2. start_timeline  one waiting row per moment
  3. fill_timeline   in the background: download each version, read its imports, keep the graph

A finished moment never changes, so it is made once and reused. As with indexing, the code is
only read as text and never run.
"""

import logging
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import Session

from app.code_graph import IMPORT_LANGUAGES, PathIndex, extract_imports
from app.config import settings
from app.db import SessionLocal
from app.file_filter import decode_source
from app.github_client import GitHubClient, GitHubError, RepoRef, read_tarball
from app.indexing import select_files
from app.models import Repository, Snapshot

logger = logging.getLogger("gitlas.timeline")

MOMENTS = 7  # stops before today
FEWEST_RELEASES = 4  # with fewer than this, dates tell the story better
DOWNLOADS = 2  # at a time: each one is held in memory
LONGEST_TAG = 60

_VERSION = re.compile(r"\d+(?:\.\d+)*")


@dataclass(frozen=True)
class Moment:
    label: str  # what the slider shows
    ref: str  # the tag or commit
    date: datetime


# ---------------------------------------------------------------- 1. which moments


# Releases ko purane se naye tak lagata hai aur sirf aage badhne wale rakhta hai. Projects purane
# version bhi theek karte rehte hain (2.3.1 ke baad 2.2.5); woh rakhte toh map beech mein peeche
# chala jaata.
def _main_line(releases: list[dict], until: datetime) -> list[Moment]:
    """The releases that moved the project forward, oldest first."""
    kept: list[Moment] = []
    highest: list[int] = []
    for release in sorted(releases, key=lambda item: item.get("published_at") or ""):
        tag = release["tag_name"]
        if release["draft"] or release["prerelease"] or len(tag) > LONGEST_TAG:
            continue
        date = datetime.fromisoformat(release["published_at"])
        found = _VERSION.search(tag)
        version = [int(part) for part in found.group().split(".")] if found else highest
        if date <= until and version >= highest:
            kept.append(Moment(tag, tag, date))
            highest = version
    return kept


# Bahut saare moments mein se kuch chunta hai jo samay mein barabar doori pe hon, pehla aur aakhri
# hamesha. "Har dasva release" lete toh jis mahine 50 release hue wahi mahina chha jaata.
def _spread(moments: list[Moment], count: int) -> list[Moment]:
    """At most `count` of them, evenly spaced in time, with the first and the last."""
    if len(moments) <= count:
        return moments
    first, last = moments[0].date, moments[-1].date
    step = (last - first) / (count - 1)
    nearest = [
        min(moments, key=lambda moment: abs(moment.date - (first + step * number)))
        for number in range(count)
    ]
    return list(dict.fromkeys(nearest))  # one release may be the nearest to two of them


# Jis repo ke releases nahi (ya bahut kam) hain, uski umar ko barabar hisson mein baant ke har
# tareekh ka commit leta hai. Beech mein kuch badla hi na ho toh woh tareekh chhod dete hain.
def _by_date(github: GitHubClient, ref: RepoRef, branch: str, until: datetime) -> list[Moment]:
    start = datetime.fromisoformat(github.get_repo(ref)["created_at"])
    step = (until - start) / (MOMENTS + 1)
    dates = [start + step * number for number in range(1, MOMENTS + 1)]
    with ThreadPoolExecutor() as pool:
        commits = list(pool.map(lambda date: github.get_commit_at(ref, branch, date), dates))
    moments: dict[str, Moment] = {}
    seen = set()
    for date, sha in zip(dates, commits, strict=True):
        label = f"{date.day} {date:%b %Y}"
        if sha and sha not in seen and label not in moments:
            moments[label] = Moment(label, sha, date)
            seen.add(sha)
    return list(moments.values())


# Slider pe kaunse moments honge: releases kaafi hon toh releases, warna tareekhein. `until` indexed
# commit ka samay hai, kyunki slider ka aakhri stop "aaj" wahi hai.
def pick_moments(github: GitHubClient, ref: RepoRef, branch: str, until: datetime) -> list[Moment]:
    """The stops of the slider before today, oldest first. Raises GitHubError."""
    releases = _main_line(github.list_releases(ref), until)
    if len(releases) >= FEWEST_RELEASES:
        return _spread(releases, MOMENTS)
    return _by_date(github, ref, branch, until)


# ---------------------------------------------------------------- 2. and 3. recording them


# Har naye moment ki "waiting" row banata hai. Jo pehle ban chuke hain woh rehte hain; fail hue ya
# ab na chahiye wale hat jaate hain. Repo ki row lock karte hain, taaki do click ek saath aayein toh
# kaam do baar na ho; kaam pehle se chal raha ho toh False.
def start_timeline(db: Session, repository_id: int, moments: list[Moment]) -> bool:
    """Add a waiting row for each moment that isn't recorded yet. False if a job is running."""
    db.get(Repository, repository_id, with_for_update=True)
    mine = Snapshot.repository_id == repository_id
    if db.scalar(select(Snapshot.id).where(mine, Snapshot.status == "waiting").limit(1)):
        db.commit()
        return False
    labels = [moment.label for moment in moments]
    db.execute(
        delete(Snapshot).where(
            mine, or_(Snapshot.status == "failed", Snapshot.label.not_in(labels))
        )
    )
    recorded = set(db.scalars(select(Snapshot.label).where(mine)))
    for moment in moments:
        if moment.label not in recorded:
            db.add(
                Snapshot(
                    repository_id=repository_id,
                    label=moment.label,
                    ref=moment.ref,
                    date=moment.date,
                )
            )
    db.commit()
    return True


# Ek purane version ka import graph banata hai: file list, download, phir har file ke imports. Wahi
# filter aur wahi limits jo indexing mein hain, warna purana aur aaj ka map barabari se compare nahi
# hote. Samay khatam ho gaya ho toh shuru hi nahi karta.
def _read_version(
    github: GitHubClient, ref: RepoRef, version: str, deadline: float
) -> dict[str, list[str]]:
    """The import graph at a tag or commit: path -> the files it imports."""
    if time.monotonic() > deadline:
        raise TimeoutError("No time left for this version.")
    entries, truncated = github.get_tree(ref, version)
    if truncated:
        raise GitHubError("GitHub returned only part of the file list.")
    selected, _ = select_files(entries)
    code = {path: lang for path, lang in selected.items() if lang in IMPORT_LANGUAGES}
    if not code:
        return {}
    tarball = github.download_tarball(ref, version, settings.max_tarball_bytes)
    files = read_tarball(tarball, set(code), settings.max_file_bytes)
    texts = {path: decode_source(data) for path, data in files.items()}
    texts = {path: text for path, text in texts.items() if text is not None}
    index = PathIndex(set(texts))
    return {
        path: extract_imports(path, text, code[path], index).internal
        for path, text in texts.items()
    }


# Background job: har waiting moment ka graph banake save karta hai, ek ek karke, taaki page unhe
# aate hue dikha sake. Ek version fail ho (bahut bada, GitHub busy) toh sirf wahi "failed" hota hai,
# baaki chalte rehte hain. Kabhi exception bahar nahi phenkta.
def fill_timeline(repository_id: int, github: GitHubClient, deadline: float) -> None:
    """Record every waiting moment of a repository. Never raises."""
    try:
        with SessionLocal() as db, ThreadPoolExecutor(max_workers=DOWNLOADS) as pool:
            rows = db.execute(
                select(Snapshot.id, Snapshot.ref, Repository.owner, Repository.name)
                .join(Repository, Repository.id == Snapshot.repository_id)
                .where(Repository.id == repository_id, Snapshot.status == "waiting")
                .order_by(Snapshot.date)
            ).all()
            db.commit()  # don't hold a transaction open while downloading
            jobs = {
                pool.submit(
                    _read_version, github, RepoRef(row.owner, row.name), row.ref, deadline
                ): row
                for row in rows
            }
            for job in as_completed(jobs):
                row = jobs[job]
                try:
                    values = {"status": "ready", "imports": job.result()}
                except Exception as exc:
                    logger.warning("No snapshot of %s/%s %s: %s", row.owner, row.name, row.ref, exc)
                    values = {"status": "failed"}
                db.execute(update(Snapshot).where(Snapshot.id == row.id).values(**values))
                db.commit()
    except Exception:
        logger.exception("Recording the timeline of repository %s failed", repository_id)
    finally:
        github.close()


# Server band hone ya host ke time limit se jo moments beech mein reh gaye unhe "failed" karta hai,
# taaki page hamesha "chal raha hai" na dikhaye aur user dobara try kar sake.
def recover_interrupted_timelines(db: Session, idle_seconds: int = 0) -> int:
    """Mark moments left waiting by a server that stopped as failed (see
    recover_interrupted_jobs for `idle_seconds`)."""
    waiting = update(Snapshot).where(Snapshot.status == "waiting")
    if idle_seconds:
        waiting = waiting.where(Snapshot.created_at < func.now() - timedelta(seconds=idle_seconds))
    result = db.execute(waiting.values(status="failed"))
    db.commit()
    return result.rowcount
