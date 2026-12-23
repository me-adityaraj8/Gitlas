"""Search over a repository's chunks: keyword, semantic, and hybrid.

- Keyword: finds chunks containing the query's words (in code, symbol names
  and paths), then ranks them with a few simple, explainable rules.
- Semantic: embeds the query and finds the chunks whose vectors are closest
  (cosine distance, computed by pgvector inside Postgres).
- Hybrid: runs both and merges the two rankings with reciprocal rank fusion
  (RRF): score = sum of 1 / (60 + rank) over the lists a chunk appears in.
  Chunks that rank well in both lists rise to the top.
"""

import logging
import re
from dataclasses import dataclass, field

from sqlalchemy import case, desc, false, func, literal, or_, select
from sqlalchemy.orm import Session

from app.code_graph import is_example_path, is_test_path
from app.embeddings import Embedder, EmbeddingError
from app.models import Chunk, RepoFile

logger = logging.getLogger("gitlas.search")

RRF_K = 60  # the standard constant from the original RRF paper
CANDIDATES = 400  # keyword candidates fetched before ranking
NAMED_FILE_BONUS = 1000  # puts files named in the query above any other keyword match
CODE_NAME_WEIGHT = 10  # "verify_token" in a question says far more than "run" or "order"


@dataclass
class Hit:
    chunk_id: int
    path: str
    language: str
    symbol: str | None
    kind: str
    start_line: int
    end_line: int
    content: str
    score: float
    match_lines: list[int] = field(default_factory=list)  # lines containing query words


@dataclass
class SearchOutcome:
    mode: str  # the strategy actually used: keyword | semantic | hybrid
    hits: list[Hit]
    notice: str | None = None  # e.g. why semantic search fell back to keyword


# Words too common to help find code ("how does the router work" -> "router", "work").
STOP_WORDS = set(
    "a an and are as at be by can could do does for from has have how i if in into is it its "
    "me my of on or should so that the their them then there these this to use used uses using "
    "was we what when where which who why will with would you your "
    # Said about the repository itself, so they match everywhere or nowhere useful.
    "about all codebase explain please project repo repository tell".split()
)
CHANGELOG = re.compile(r"(changelog|changes|history|releases?|news)\b")
MIN_SIMILARITY = 0.05  # semantic hits below this are unrelated noise


# Word ka aam English ending hatata hai ("tokens" se "token", "dependencies" se "dependenc"), taaki
# search ek hi word ke alag roop bhi dhoondh le.
def stem(word: str) -> str:
    """Strip a common English ending so "tokens" finds "token" and "verified" finds "verify".

    Matching is by substring, so a stem must be the part all forms share: "dependenc" finds
    both "dependency" and "dependencies".
    """
    if len(word) <= 4:
        return word
    for ending, shortest in (("ies", 4), ("y", 4), ("ied", 3), ("ing", 3), ("ed", 3), ("es", 3)):
        if word.endswith(ending) and len(word) - len(ending) >= shortest:
            return word[: -len(ending)]
    if word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


# User ke sawaal se kaam ke words nikaalta hai: lowercase, "how/the/is" jaise aam words hata ke,
# stem karke, bina duplicate. Keyword search inhi words pe chalta hai.
def query_terms(query: str) -> list[str]:
    """The query's useful words, lowercased and stemmed, without duplicates."""
    words = re.findall(r"[A-Za-z0-9_$]+", query.lower())
    useful = [word for word in words if len(word) >= 2 and word not in STOP_WORDS]
    terms: list[str] = []
    for word in useful or words:  # a query of only common words still searches for them
        term = stem(word)
        if len(term) >= 2 and term not in terms:
            terms.append(term)
    return terms[:8]


# Sawaal mein likhe file names nikaalta hai, jaise "src/index.js" ya "config.py". Inke chunks sabse
# upar aate hain, kyunki user ne khud bata diya ki kaunsi file dekhni hai.
def file_names(query: str) -> list[str]:
    """File names and paths written in the query: words with an extension."""
    return re.findall(r"[\w@./-]*\w\.[A-Za-z]\w*", query)[:4]


# Sawaal mein likhe function ya class ke naam nikaalta hai, jaise "verify_token" ya "renderOrders".
# Search mein inka wazan zyada hota hai, warna "run" jaise aam words wali files jeet jaati hain aur
# model keh deta hai ki woh function hai hi nahi.
def code_names(query: str) -> list[str]:
    """Names of functions and classes written in the query: snake_case or camelCase words."""
    words = re.findall(r"[A-Za-z_$][\w$]*", query)
    return [word for word in words if "_" in word.strip("_") or re.search(r"[a-z][A-Z]", word)]


# Word ko SQL LIKE pattern banata hai, aur "_" ya "%" ko escape karta hai taaki woh wildcard ki
# tarah kaam na karein.
def _like(term: str, before: str = "%", after: str = "%") -> str:
    # "_" and "%" are wildcards in LIKE patterns; escape them to match literally.
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"{before}{escaped}{after}"


# Jin chunks ke code, symbol ya path mein query ke words hain, unhe DB se laata hai aur
# _keyword_score se rank karta hai. Embeddings na hon tab bhi yeh search hamesha chalti hai.
def keyword_search(db: Session, repository_id: int, query: str, limit: int = 20) -> list[Hit]:
    terms = query_terms(query)
    if not terms:
        return []
    names = {stem(name.lower()) for name in code_names(query)}
    weights = {term: CODE_NAME_WEIGHT if term in names else 1 for term in terms}
    has_term = [
        or_(
            Chunk.content.ilike(_like(term), escape="\\"),
            func.coalesce(Chunk.symbol, "").ilike(_like(term), escape="\\"),
            Chunk.path.ilike(_like(term), escape="\\"),
        )
        for term in terms
    ]
    matched = sum(
        (
            case((condition, weight), else_=0)
            for condition, weight in zip(has_term, weights.values(), strict=True)
        ),
        literal(0),
    )
    # "index.js" names src/index.js as well as index.js; "src/index.js" names only the first.
    named = or_(
        false(),
        *(
            Chunk.path.ilike(_like(name, before, after=""), escape="\\")
            for name in file_names(query)
            for before in ("", "%/")
        ),
    )
    rows = db.execute(
        select(Chunk, named.label("named"))
        .where(Chunk.repository_id == repository_id, or_(named, *has_term))
        # Best candidates first, so the limit drops only chunks that would rank low anyway.
        .order_by(desc("named"), matched.desc(), Chunk.id)
        .limit(CANDIDATES)
    ).all()

    phrase = query.strip().lower()
    hits = []
    for chunk, is_named in rows:
        score = _keyword_score(chunk, weights, phrase) + (NAMED_FILE_BONUS if is_named else 0)
        if score > 0:
            hits.append(_hit(chunk, score, terms))
    hits.sort(key=lambda hit: hit.score, reverse=True)
    return hits[:limit]


# Ek chunk ko points deta hai: word kitni baar aaya, function ka naam ya file ka naam usi word pe
# hai ya nahi, poora phrase mila ya nahi. `weights` batata hai kaunsa word kitna zaroori hai.
# Tests aur examples ko thoda kam points, taaki asli code upar aaye; par sawaal hi tests ke baare
# mein ho toh test files ko zyada. Changelog mein har feature ka naam hota hai par samjhaya kuch
# nahi hota, isliye use aadhe points.
def _keyword_score(chunk: Chunk, weights: dict[str, int], phrase: str) -> float:
    text = chunk.content.lower()
    symbol = (chunk.symbol or "").lower()
    path = chunk.path.lower()
    name = path.rsplit("/", 1)[-1]

    score = 0.0
    matched = 0
    for term, weight in weights.items():
        count = text.count(term)
        in_symbol = term in symbol
        in_path = term in path
        if count or in_symbol or in_path:
            matched += weight
        points = min(count, 5)  # more mentions help, up to a point
        points += 6 if in_symbol else 0  # the function or class is named after it
        points += 3 if term in name else (1 if in_path else 0)
        score += points * weight
    if len(phrase) >= 3 and len(weights) > 1 and phrase in text:
        score += 8  # the exact phrase appears
    score *= matched / sum(weights.values())  # chunks with all the words beat chunks with some
    if is_test_path(chunk.path) and "test" in weights:
        score *= 2  # "where is this tested?" wants the tests
    elif is_test_path(chunk.path) or is_example_path(chunk.path):
        score *= 0.8  # prefer application code over tests and examples
    elif (
        CHANGELOG.match(name)
        and chunk.language in ("markdown", "text")
        and not CHANGELOG.search(phrase)
    ):
        score *= 0.5  # a changelog names every feature but explains none
    return score


# Query ke vector ke sabse paas wale chunks pgvector se dhoondhta hai (cosine distance). Isse "login
# kaise hota hai" jaise sawaal ka code mil jaata hai, chahe usme woh words na hon.
def semantic_search(
    db: Session, repository_id: int, query_vector: list[float], limit: int = 20
) -> list[Hit]:
    distance = Chunk.embedding.cosine_distance(query_vector)
    rows = db.execute(
        select(Chunk, distance.label("distance"))
        .where(Chunk.repository_id == repository_id, Chunk.embedding.is_not(None))
        .order_by(distance)
        .limit(limit)
    ).all()
    return [
        _hit(row.Chunk, 1 - row.distance, []) for row in rows if 1 - row.distance >= MIN_SIMILARITY
    ]


# Keyword aur semantic dono rankings ko RRF se milata hai: har list mein rank ke hisaab se
# 1/(60+rank) jodta hai. Jo chunk dono mein achha rank kare, woh sabse upar aata hai.
def reciprocal_rank_fusion(rankings: list[list[Hit]], limit: int = 20) -> list[Hit]:
    merged: dict[int, Hit] = {}
    scores: dict[int, float] = {}
    for ranking in rankings:
        for rank, hit in enumerate(ranking, start=1):
            scores[hit.chunk_id] = scores.get(hit.chunk_id, 0.0) + 1 / (RRF_K + rank)
            if hit.chunk_id not in merged or hit.match_lines:
                merged[hit.chunk_id] = hit  # keep the keyword version: it knows match lines
    ordered = sorted(scores, key=lambda chunk_id: scores[chunk_id], reverse=True)[:limit]
    results = []
    for chunk_id in ordered:
        hit = merged[chunk_id]
        hit.score = round(scores[chunk_id], 6)
        results.append(hit)
    return results


# Check karta hai ki is repo ke kisi chunk ka vector bana hai ya nahi. Na ho toh semantic search ka
# koi matlab nahi.
def has_embeddings(db: Session, repository_id: int) -> bool:
    return (
        db.scalar(
            select(Chunk.id)
            .where(Chunk.repository_id == repository_id, Chunk.embedding.is_not(None))
            .limit(1)
        )
        is not None
    )


# Search ka main function: keyword, semantic ya hybrid chalata hai. Semantic na chal sake (key nahi,
# vectors nahi, error) toh keyword pe aa jaata hai aur user ko notice mein wajah batata hai.
def search(
    db: Session,
    repository_id: int,
    query: str,
    mode: str,
    embedder: Embedder | None,
    limit: int = 20,
) -> SearchOutcome:
    """Run the requested strategy, falling back to keyword search when semantic can't run."""
    if mode == "keyword":
        return SearchOutcome("keyword", keyword_search(db, repository_id, query, limit))

    notice = None
    if embedder is None:
        notice = "Semantic search is off on this server, so these are keyword results."
    elif not has_embeddings(db, repository_id):
        notice = "This repository has no embeddings yet, so these are keyword results."
    else:
        try:
            vector = embedder.embed([query], input_type="query")[0]
        except EmbeddingError as exc:
            logger.warning("Semantic search failed, using keyword search: %s", exc)
            notice = "Search by meaning is busy right now, so these are keyword results."
        else:
            semantic = semantic_search(db, repository_id, vector, limit * 2)
            if mode == "semantic":
                return SearchOutcome("semantic", semantic[:limit])
            keyword = keyword_search(db, repository_id, query, limit * 2)
            return SearchOutcome("hybrid", reciprocal_rank_fusion([keyword, semantic], limit))
    return SearchOutcome("keyword", keyword_search(db, repository_id, query, limit), notice)


# "Jump to file" ke liye: jin files ke path mein query hai unki list. Naam mein match wali, naam se
# shuru hone wali aur chhote path wali files pehle aati hain.
def search_files(db: Session, repository_id: int, query: str, limit: int = 10) -> list[dict]:
    """Files whose path contains the query (for "jump to file")."""
    needle = query.strip().lower()
    if not needle:
        return []
    rows = db.execute(
        select(RepoFile.path, RepoFile.language, RepoFile.line_count)
        .where(
            RepoFile.repository_id == repository_id,
            RepoFile.path.ilike(_like(needle), escape="\\"),
        )
        .limit(200)
    ).all()

    # Sort karne ki key: file ke naam mein match pehle, phir naam query se shuru ho, phir chhota
    # path.
    def rank(row) -> tuple:
        name = row.path.rsplit("/", 1)[-1].lower()
        return (needle not in name, not name.startswith(needle), len(row.path))

    return [
        {"path": row.path, "language": row.language, "line_count": row.line_count}
        for row in sorted(rows, key=rank)[:limit]
    ]


# DB ke Chunk ko API ke Hit mein badalta hai, aur woh lines yaad rakhta hai jinme query ke words
# hain, taaki UI unhe highlight kar sake.
def _hit(chunk: Chunk, score: float, terms: list[str]) -> Hit:
    match_lines = []
    if terms:
        for offset, line in enumerate(chunk.content.split("\n")):
            lowered = line.lower()
            if any(term in lowered for term in terms):
                match_lines.append(chunk.start_line + offset)
    return Hit(
        chunk_id=chunk.id,
        path=chunk.path,
        language=chunk.language,
        symbol=chunk.symbol,
        kind=chunk.kind,
        start_line=chunk.start_line,
        end_line=chunk.end_line,
        content=chunk.content,
        score=round(score, 4),
        match_lines=match_lines[:20],
    )


# Chunk ka chhota hissa (12 lines) deta hai jo pehli match wali line ke aas-paas ho. Search results
# aur model ko dikhane mein poora chunk nahi, yahi hissa kaafi hai.
def snippet(hit: Hit, max_lines: int = 12) -> tuple[int, str]:
    """A short excerpt of the chunk around its first matching line."""
    lines = hit.content.split("\n")
    first = (hit.match_lines[0] - hit.start_line) if hit.match_lines else 0
    start = max(0, min(first - 2, len(lines) - max_lines))
    return hit.start_line + start, "\n".join(lines[start : start + max_lines])
