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


# ---------------------------------------------------------------- accounts


class RegisterIn(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=8, max_length=128)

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

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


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
