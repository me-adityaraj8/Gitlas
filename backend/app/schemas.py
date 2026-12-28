"""Pydantic models that define the JSON the API accepts and returns.

Request bodies are validated automatically: a bad value never reaches our
code, and the client gets a 422 response that says which field is wrong.
"""

import re
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class HealthOut(BaseModel):
    status: Literal["ok", "degraded"]
    database: Literal["up", "down"]
    semantic_search: bool  # true when an embeddings API key is configured
    assistant: bool  # true when an LLM API key is configured
    sign_in_with: list[str]  # "github", "google": the ones with an OAuth app configured


# ---------------------------------------------------------------- accounts


class RegisterIn(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=8, max_length=128)

    # Sign up pe email ke spaces hatata hai, lowercase karta hai aur format check karta hai. Isse
    # "A@x.com" aur "a@x.com" do alag accounts nahi bante.
    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not _EMAIL.match(value):
            raise ValueError("Enter a valid email address")
        return value


class LoginIn(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=128)

    # Login pe bhi email ko waise hi lowercase karta hai jaise sign up pe kiya tha, taaki same email
    # hamesha match kare.
    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class OAuthStartOut(BaseModel):
    url: str
    state: str
    verifier: str


class OAuthSignInIn(BaseModel):
    code: str = Field(min_length=1, max_length=512)
    verifier: str = Field(min_length=43, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    created_at: datetime


class AuthOut(BaseModel):
    token: str
    user: UserOut


# ---------------------------------------------------------------- repositories


class RepositoryIn(BaseModel):
    url: str = Field(min_length=1, max_length=300)


class FolderOut(BaseModel):
    path: str
    files: int
    lines: int


class RepositoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner: str
    name: str
    full_name: str
    description: str | None
    html_url: str
    default_branch: str
    stars: int
    languages: dict[str, int]
    commit_sha: str | None
    status: Literal["queued", "indexing", "ready", "failed"]
    stage: str | None
    error: str | None
    warning: str | None
    files_total: int
    files_indexed: int
    files_skipped: int
    chunks_total: int
    chunks_embedded: int
    created_at: datetime
    indexed_at: datetime | None
    folders: list[FolderOut]


class RepositoryDetailOut(RepositoryOut):
    insights: dict[str, Any] | None
    notes: str


class FileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    path: str
    language: str
    line_count: int
    size_bytes: int


class FileContentOut(FileOut):
    content: str
    imports: list[str]  # files in this repository that this file imports
    imported_by: list[str]  # files in this repository that import this file
    packages: list[str]  # external packages this file uses
    github_url: str  # this file on GitHub, at the indexed commit


class ArchitectureOut(BaseModel):
    folders: list[dict[str, Any]]
    most_imported: list[dict[str, Any]]
    folder_links: list[dict[str, Any]]
    packages: list[dict[str, Any]]
    edges: int


class GraphFileOut(BaseModel):
    path: str
    role: str  # tests, examples, routes, components, config or library (see code_graph.file_role)
    imports: list[str]  # files in this repository that this file imports


class GraphOut(BaseModel):
    commit_sha: str | None
    files: list[GraphFileOut]


# ---------------------------------------------------------------- pull requests


class PullSummaryOut(BaseModel):
    number: int
    title: str
    author: str
    draft: bool
    created_at: datetime


class PullFileOut(BaseModel):
    path: str
    previous_path: str | None  # where a renamed file was before
    status: str  # GitHub's word: added, removed, modified, renamed, copied, changed or unchanged
    additions: int
    deletions: int


class PullOut(PullSummaryOut):
    state: Literal["open", "closed", "merged"]
    html_url: str
    changed_files: int  # as GitHub counts them; `files` holds the first 300
    additions: int
    deletions: int
    files: list[PullFileOut]


class NotesIn(BaseModel):
    notes: str = Field(max_length=20_000)


# ---------------------------------------------------------------- search


class SearchResultOut(BaseModel):
    chunk_id: int
    path: str
    language: str
    symbol: str | None
    kind: str
    start_line: int
    end_line: int
    score: float
    match_lines: list[int]
    snippet_start_line: int
    snippet: str


class FileMatchOut(BaseModel):
    path: str
    language: str
    line_count: int


class SearchOut(BaseModel):
    query: str
    mode: Literal["keyword", "semantic", "hybrid"]  # the strategy that actually ran
    notice: str | None
    took_ms: int
    results: list[SearchResultOut]
    files: list[FileMatchOut]


# ---------------------------------------------------------------- assistant


# Sawaal ke aage-peeche ke spaces hatata hai aur khaali sawaal pe error deta hai, taaki model ko
# bekaar request na jaaye.
def _clean_question(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("Ask a question")
    return value


class QuestionIn(BaseModel):
    question: str = Field(min_length=1, max_length=2_000)

    _clean = field_validator("question")(_clean_question)


class ConversationIn(BaseModel):
    repository_id: int
    question: str | None = Field(default=None, min_length=1, max_length=2_000)


class CitationOut(BaseModel):
    id: str  # the [S#] marker used in the answer text
    path: str
    start_line: int
    end_line: int
    symbol: str | None = None


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    role: Literal["user", "assistant"]
    content: str
    citations: list[CitationOut]
    evidence: Literal["sufficient", "partial", "insufficient"] | None
    retrieval: dict[str, Any] | None
    model: str | None
    input_tokens: int | None
    output_tokens: int | None
    latency_ms: int | None
    created_at: datetime


class ConversationSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    repository_id: int
    title: str
    created_at: datetime
    updated_at: datetime


class ConversationOut(ConversationSummaryOut):
    messages: list[MessageOut]


class ExchangeOut(BaseModel):
    conversation: ConversationSummaryOut
    question: MessageOut
    answer: MessageOut


class GuideOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    repository_id: int
    commit_sha: str
    content: str
    citations: list[CitationOut]
    evidence: Literal["sufficient", "partial", "insufficient"] | None
    model: str | None
    input_tokens: int | None
    output_tokens: int | None
    latency_ms: int | None
    created_at: datetime
    outdated: bool = False  # the repository was re-indexed at a newer commit since


class UsageOut(BaseModel):
    questions_today: int
    questions_per_day: int
    questions_left: int
    repositories: int
    repositories_max: int
    max_repo_files: int  # a larger repository is indexed in part
    max_repo_bytes: int


# ---------------------------------------------------------------- wiki


class WikiRepositoryOut(BaseModel):
    """The public facts about the repository a wiki describes (nothing about its user)."""

    model_config = ConfigDict(from_attributes=True)

    owner: str
    name: str
    full_name: str
    description: str | None
    html_url: str
    default_branch: str
    stars: int


class WikiPageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    slug: str
    number: str
    depth: int
    title: str
    summary: str
    files: list[str]
    status: Literal["pending", "ready", "failed"]
    content: str
    citations: list[CitationOut]


class WikiOut(BaseModel):
    repository: WikiRepositoryOut
    commit_sha: str
    shared: bool  # anyone with the link can read it
    status: Literal["queued", "planning", "writing", "ready", "failed"]
    error: str | None
    model: str | None
    input_tokens: int
    output_tokens: int
    created_at: datetime
    updated_at: datetime
    finished_at: datetime | None
    outdated: bool  # the repository was re-indexed at a newer commit since
    pages: list[WikiPageOut]


class WikiSharingIn(BaseModel):
    shared: bool


class WikiSummaryOut(BaseModel):
    """A shared wiki in the public list."""

    owner: str
    name: str
    full_name: str
    description: str | None
    stars: int
    pages: int
    finished_at: datetime | None


# ---------------------------------------------------------------- first issues


class GuessedFileOut(BaseModel):
    path: str
    reason: str  # why this file: what in the issue pointed to it


class IssueOut(BaseModel):
    number: int
    title: str
    author: str
    html_url: str
    labels: list[str]
    comments: int
    created_at: datetime
    files: list[GuessedFileOut]  # best guess first; empty when nothing pointed to a file


class FirstIssuesOut(BaseModel):
    for_beginners: bool  # false: none are marked for beginners, so these only ask for help
    issues: list[IssueOut]


# ---------------------------------------------------------------- time travel


class MomentOut(BaseModel):
    id: int
    label: str  # a release, or a date when the repository has too few releases
    date: datetime
    status: Literal["waiting", "ready", "failed"]


class TimelineOut(BaseModel):
    running: bool
    moments: list[MomentOut]  # oldest first


# ---------------------------------------------------------------- the key for AI apps


class McpKeyStatusOut(BaseModel):
    created_at: datetime | None  # null when there is no key
    used_at: datetime | None  # when an AI app last used it


class McpKeyOut(BaseModel):
    key: str  # the only time it is sent
