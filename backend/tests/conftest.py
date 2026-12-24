"""Shared test setup.

Tests run against a separate database (gitlas_test by default) that is
migrated with Alembic once per test session and emptied before every test.
External services are never called: API keys are blanked here, and tests that
need GitHub, embeddings or an LLM use the fakes in tests/fakes.py.
"""

import os
from pathlib import Path

# These must be set before anything imports app.config.
TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://gitlas:gitlas@localhost:5433/gitlas_test",
)
os.environ["DATABASE_URL"] = TEST_DATABASE_URL
for key in (
    "GITHUB_TOKEN",
    "GITHUB_CLIENT_ID",
    "GITHUB_CLIENT_SECRET",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "VOYAGE_API_KEY",
    "GEMINI_API_KEY",
    "GROQ_API_KEY",
    "ANTHROPIC_API_KEY",
    "LLM_PROVIDER",
    "LLM_MODEL",
    "LLM_EFFORT",
):
    os.environ[key] = ""

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402

BACKEND_DIR = Path(__file__).resolve().parents[1]
TABLES = (
    "users, auth_sessions, repositories, files, chunks, conversations, messages, "
    "repo_guides, wikis, wiki_pages, snapshots"
)


def _ensure_test_database() -> None:
    url = make_url(TEST_DATABASE_URL)
    admin = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        exists = conn.execute(
            text("SELECT 1 FROM pg_database WHERE datname = :name"), {"name": url.database}
        ).scalar()
        if not exists:
            conn.execute(text(f'CREATE DATABASE "{url.database}"'))
    admin.dispose()


@pytest.fixture(scope="session", autouse=True)
def migrated_database() -> None:
    _ensure_test_database()
    config = Config()  # no ini file, so Alembic leaves the test logging alone
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    command.upgrade(config, "head")


@pytest.fixture(autouse=True)
def clean_database(migrated_database: None) -> None:
    from app.db import engine

    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {TABLES} RESTART IDENTITY CASCADE"))


@pytest.fixture(autouse=True)
def embed_at_once(monkeypatch) -> None:
    """Embeddings are made in a thread of their own; tests wait for them instead."""
    from app import indexing
    from app.routes import repositories

    monkeypatch.setattr(repositories, "start_embedding", indexing.embed_repository)


@pytest.fixture(autouse=True)
def reset_rate_limits() -> None:
    from app.rate_limit import reset_all_limiters

    reset_all_limiters()


@pytest.fixture
def db():
    from app.db import SessionLocal

    with SessionLocal() as session:
        yield session


@pytest.fixture
def client():
    from app.main import app
    from app.providers import get_embedder, get_github_client, get_llm
    from tests.fakes import FakeGitHub

    # Safe defaults: no test reaches GitHub, Voyage AI or Claude. Tests that need a
    # service working replace these with fakes (see tests/fakes.py).
    app.dependency_overrides[get_github_client] = lambda: FakeGitHub()
    app.dependency_overrides[get_embedder] = lambda: None
    app.dependency_overrides[get_llm] = lambda: None
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def register(
    client, email: str = "ada@example.com", password: str = "correct horse battery"
) -> dict:
    """Create an account and return headers that authenticate as it."""
    response = client.post("/api/auth/register", json={"email": email, "password": password})
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}


@pytest.fixture
def auth_headers(client) -> dict:
    return register(client)
