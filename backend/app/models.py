"""Database tables, defined as SQLAlchemy models.

Deleting a user or repository removes everything that belongs to it: the
foreign keys use ON DELETE CASCADE, so the database does the clean-up.
See docs/DATABASE.md for a diagram.
"""

from datetime import datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base

# Length of every embedding vector. It must match the embedding model's output
# (voyage-code-4 returns 1024 numbers by default). Changing it needs a migration.
EMBEDDING_DIMENSIONS = 1024


# Har table ke `created_at` column ke liye chhota helper. Time database khud daalta hai
# (server_default), isliye har model mein yahi line baar baar nahi likhni padti.
def _created_at() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now())


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    # Empty for accounts that sign in with GitHub or Google, which have no password here.
    password_hash: Mapped[str | None] = mapped_column(String(255))
    github_id: Mapped[int | None] = mapped_column(BigInteger, unique=True)
    google_id: Mapped[str | None] = mapped_column(String(255), unique=True)
    # The key AI apps connect with (see app/mcp_server.py). As with sessions, only a hash is kept.
    mcp_key_hash: Mapped[str | None] = mapped_column(String(64), unique=True)
    mcp_key_created_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    mcp_key_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = _created_at()


class AuthSession(Base):
    """A signed-in browser. We store only a SHA-256 hash of the token we hand out."""

    __tablename__ = "auth_sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = _created_at()
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Repository(Base):
    """A GitHub repository a user added, plus the state of its indexing job."""

    __tablename__ = "repositories"
    __table_args__ = (
        UniqueConstraint("user_id", "owner", "name", name="uq_repositories_user_repo"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)

    # Metadata from GitHub
    owner: Mapped[str] = mapped_column(String(100))
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str | None] = mapped_column(Text)
    html_url: Mapped[str] = mapped_column(String(300))
    default_branch: Mapped[str] = mapped_column(String(255))
    stars: Mapped[int] = mapped_column(Integer, default=0)
    languages: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)  # language -> bytes
    commit_sha: Mapped[str | None] = mapped_column(String(40))  # the commit that was indexed

    # Indexing job: status is queued | indexing | ready | failed
    status: Mapped[str] = mapped_column(String(20), default="queued")
    stage: Mapped[str | None] = mapped_column(String(30))
    error: Mapped[str | None] = mapped_column(Text)  # why indexing failed
    # Set when the repository is usable but limited, e.g. semantic search is off.
    warning: Mapped[str | None] = mapped_column(Text)
    files_total: Mapped[int] = mapped_column(Integer, default=0)
    files_indexed: Mapped[int] = mapped_column(Integer, default=0)
    files_skipped: Mapped[int] = mapped_column(Integer, default=0)
    chunks_total: Mapped[int] = mapped_column(Integer, default=0)
    chunks_embedded: Mapped[int] = mapped_column(Integer, default=0)

    created_at: Mapped[datetime] = _created_at()
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    indexed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    # Facts computed while indexing (see app/insights.py) and the user's own notes.
    insights: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    notes: Mapped[str] = mapped_column(Text, default="", server_default="")

    # Repo ka "owner/name" wala naam deta hai, jaise "expressjs/express". Logs, prompts aur UI sab
    # jagah yahi naam dikhta hai.
    @property
    def full_name(self) -> str:
        return f"{self.owner}/{self.name}"

    # Repo ke main folders aur unki files ki ginti, jo indexing ne pehle se nikaal rakhi hai.
    # Repositories page isi se har repo ka chhota map banata hai, bina alag request ke.
    @property
    def folders(self) -> list[dict[str, Any]]:
        return (self.insights or {}).get("folders", [])


class RepoFile(Base):
    """One source file from the indexed commit, with its full text."""

    __tablename__ = "files"
    __table_args__ = (UniqueConstraint("repository_id", "path", name="uq_files_repository_path"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    repository_id: Mapped[int] = mapped_column(ForeignKey("repositories.id", ondelete="CASCADE"))
    path: Mapped[str] = mapped_column(String(1000))
    language: Mapped[str] = mapped_column(String(30))
    size_bytes: Mapped[int] = mapped_column(Integer)
    line_count: Mapped[int] = mapped_column(Integer)
    content: Mapped[str] = mapped_column(Text)
    # The import graph (see app/code_graph.py): files in this repository that this
    # file imports, and the external packages it uses.
    imports: Mapped[list[str]] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb")
    )
    packages: Mapped[list[str]] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb")
    )


class Chunk(Base):
    """A piece of a file (a function, a class, a Markdown section, ...) used for search.

    `path` and `language` are copied from the file so search queries don't need a join.
    `embedding` stays NULL until the embedding step has processed the chunk.
    """

    __tablename__ = "chunks"

    id: Mapped[int] = mapped_column(primary_key=True)
    repository_id: Mapped[int] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), index=True
    )
    file_id: Mapped[int] = mapped_column(ForeignKey("files.id", ondelete="CASCADE"), index=True)
    path: Mapped[str] = mapped_column(String(1000))
    language: Mapped[str] = mapped_column(String(30))
    symbol: Mapped[str | None] = mapped_column(String(300))  # e.g. "Router.handle"
    # function | class | declaration | section | module | file | code (see chunking.py)
    kind: Mapped[str] = mapped_column(String(20))
    start_line: Mapped[int] = mapped_column(Integer)  # 1-based, inclusive
    end_line: Mapped[int] = mapped_column(Integer)  # 1-based, inclusive
    content: Mapped[str] = mapped_column(Text)
    embedding: Mapped[list[float] | None] = mapped_column(Vector(EMBEDDING_DIMENSIONS))


class Conversation(Base):
    __tablename__ = "conversations"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    repository_id: Mapped[int] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = _created_at()
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Message(Base):
    """One turn in a conversation. Assistant messages also carry citations and metrics."""

    __tablename__ = "messages"

    id: Mapped[int] = mapped_column(primary_key=True)
    conversation_id: Mapped[int] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(String(20))  # user | assistant
    content: Mapped[str] = mapped_column(Text)
    citations: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    evidence: Mapped[str | None] = mapped_column(String(20))  # sufficient | partial | insufficient
    retrieval: Mapped[dict[str, Any] | None] = mapped_column(JSONB)  # strategy, sources, timings
    model: Mapped[str | None] = mapped_column(String(100))
    input_tokens: Mapped[int | None] = mapped_column(Integer)
    output_tokens: Mapped[int | None] = mapped_column(Integer)
    latency_ms: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = _created_at()


class RepoGuide(Base):
    """The generated onboarding guide for a repository (one per repository).

    `commit_sha` records which indexed commit it describes, so the app can tell
    when a re-index has made it out of date.
    """

    __tablename__ = "repo_guides"

    id: Mapped[int] = mapped_column(primary_key=True)
    repository_id: Mapped[int] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), unique=True
    )
    commit_sha: Mapped[str] = mapped_column(String(40))
    content: Mapped[str] = mapped_column(Text)
    citations: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    evidence: Mapped[str | None] = mapped_column(String(20))
    model: Mapped[str | None] = mapped_column(String(100))
    input_tokens: Mapped[int | None] = mapped_column(Integer)
    output_tokens: Mapped[int | None] = mapped_column(Integer)
    latency_ms: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = _created_at()


class Wiki(Base):
    """A repository's wiki: several linked pages written by the AI model (one per repository).

    It is written in the background. `status` goes queued -> planning -> writing ->
    ready, or failed with `error`. Pages appear one by one while it is being written.
    It is private until its owner shares it. Then anyone can read it at /<owner>/<name>
    without signing in.
    """

    __tablename__ = "wikis"

    id: Mapped[int] = mapped_column(primary_key=True)
    repository_id: Mapped[int] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), unique=True
    )
    commit_sha: Mapped[str] = mapped_column(String(40))  # the indexed commit it describes
    shared: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    status: Mapped[str] = mapped_column(String(20), default="queued")
    error: Mapped[str | None] = mapped_column(Text)
    model: Mapped[str | None] = mapped_column(String(100))
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = _created_at()
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class WikiPage(Base):
    """One page of a wiki. Pages are listed by `position`; `depth` 1 pages belong to the
    nearest depth 0 page above them, so "2", "2.1", "2.2" form one section."""

    __tablename__ = "wiki_pages"
    __table_args__ = (UniqueConstraint("wiki_id", "slug", name="uq_wiki_pages_wiki_slug"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    wiki_id: Mapped[int] = mapped_column(ForeignKey("wikis.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer)
    number: Mapped[str] = mapped_column(String(10))  # "1", "2", "2.1", ...
    depth: Mapped[int] = mapped_column(Integer)  # 0 = a section, 1 = a page inside it
    slug: Mapped[str] = mapped_column(String(120))  # used in the page's URL
    title: Mapped[str] = mapped_column(String(200))
    summary: Mapped[str] = mapped_column(Text, default="")  # what the page should explain
    files: Mapped[list[str]] = mapped_column(JSONB, default=list)  # its most relevant files
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending|ready|failed
    content: Mapped[str] = mapped_column(Text, default="")  # Markdown with [S#] citations
    citations: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)


class Snapshot(Base):
    """The import graph of a repository at one moment of its past, for the Time travel page.

    `status` goes waiting -> ready, or failed when that version couldn't be read. Only paths
    and imports are kept, never the code.
    """

    __tablename__ = "snapshots"
    __table_args__ = (UniqueConstraint("repository_id", "label", name="uq_snapshots_repo_label"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    repository_id: Mapped[int] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), index=True
    )
    label: Mapped[str] = mapped_column(String(60))  # a release like "v2.1.0", or "4 Mar 2024"
    ref: Mapped[str] = mapped_column(String(60))  # the tag or commit to ask GitHub for
    date: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(20), default="waiting")
    imports: Mapped[dict[str, list[str]]] = mapped_column(JSONB, default=dict)  # path -> imports
    created_at: Mapped[datetime] = _created_at()
