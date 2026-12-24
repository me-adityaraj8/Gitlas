"""Stand-ins for GitHub and Voyage AI, so tests never touch the network."""

import hashlib
import io
import math
import re
import tarfile
from datetime import datetime

from app.github_client import GitHubError, RepoRef, TreeEntry, _not_found
from app.models import EMBEDDING_DIMENSIONS

SHA = "c0ffee" + "0" * 34

DEMO_FILES = {
    "README.md": (
        "# Demo\n\nA tiny shop API used in tests.\n\n## Running\n\nRun `python app/main.py`.\n"
    ),
    "app/__init__.py": "",
    "app/main.py": (
        "from fastapi import FastAPI\n"
        "\n"
        "from app.auth import verify_token\n"
        "from app.db import get_session\n"
        "\n"
        "app = FastAPI()\n"
        "\n"
        "\n"
        "@app.get('/orders')\n"
        "def list_orders(token: str):\n"
        '    """Return the orders of the signed-in customer."""\n'
        "    user = verify_token(token)\n"
        "    session = get_session()\n"
        "    return session.query_orders(user)\n"
    ),
    "app/auth.py": (
        "import hashlib\n"
        "\n"
        "import jwt\n"
        "\n"
        "\n"
        "def verify_token(token: str) -> str:\n"
        '    """Decode a JWT and return the user id it was issued to."""\n'
        "    payload = jwt.decode(token, 'secret', algorithms=['HS256'])\n"
        "    return payload['sub']\n"
        "\n"
        "\n"
        "def hash_password(password: str) -> str:\n"
        "    return hashlib.sha256(password.encode()).hexdigest()\n"
    ),
    "app/db.py": (
        "class Session:\n"
        "    def query_orders(self, user):\n"
        "        return [order for order in ORDERS if order['user'] == user]\n"
        "\n"
        "\n"
        "ORDERS = []\n"
        "\n"
        "\n"
        "def get_session() -> Session:\n"
        "    return Session()\n"
    ),
    "web/src/main.ts": "import { renderOrders } from './orders'\n\nrenderOrders(document.body)\n",
    "web/src/orders.ts": (
        "export function renderOrders(root: HTMLElement) {\n"
        "  root.innerHTML = '<ul id=\"orders\"></ul>'\n"
        "}\n"
    ),
    "requirements.txt": "fastapi\npyjwt\n",
    ".env": "SECRET=do-not-index\n",
    "node_modules/left-pad/index.js": "module.exports = () => {}\n",
    "logo.png": "\x89PNG",
}


def make_tarball(files: dict[str, str | bytes], top: str = "octo-shop-c0ffee0") -> bytes:
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as archive:
        for path, data in files.items():
            raw = data.encode() if isinstance(data, str) else data
            info = tarfile.TarInfo(f"{top}/{path}")
            info.size = len(raw)
            archive.addfile(info, io.BytesIO(raw))
    return buffer.getvalue()


class FakeGitHub:
    """Behaves like GitHubClient for one public repository, octo/shop."""

    def __init__(self, files: dict[str, str] | None = None, fail_at: str | None = None):
        self.files = DEMO_FILES if files is None else files
        self.fail_at = fail_at  # name of a method that should raise, to test failures
        self.closed = False
        self.pull = {
            "number": 7,
            "title": "Check the token's age",
            "user": {"login": "ada"},
            "draft": False,
            "created_at": "2026-12-20T10:00:00Z",
            "state": "closed",
            "merged": True,
            "html_url": "https://github.com/octo/shop/pull/7",
            "changed_files": 2,
            "additions": 4,
            "deletions": 1,
        }
        self.issues = [
            {
                "number": 12,
                "title": "Expired tokens are accepted",
                "body": "`verify_token` never looks at the date.",
                "user": {"login": "grace"},
                "html_url": "https://github.com/octo/shop/issues/12",
                "labels": [{"name": "Good First Issue"}, {"name": "bug"}],
                "comments": 3,
                "created_at": "2026-12-18T10:00:00Z",
            }
        ]

        self.releases: list[dict] = []
        self.versions: dict[str, dict[str, str]] = {}  # files at older tags or commits
        self.broken: set[str] = set()  # versions whose file list can't be read
        self.trees_read: list[str] = []

    def _maybe_fail(self, method: str) -> None:
        if self.fail_at == method:
            raise GitHubError("GitHub's rate limit was reached; it resets at 12:00 UTC.", 429)

    def get_repo(self, ref: RepoRef) -> dict:
        self._maybe_fail("get_repo")
        if (ref.owner.lower(), ref.name.lower()) != ("octo", "shop"):
            raise _not_found()
        return {
            "full_name": "octo/shop",
            "description": "A tiny shop",
            "html_url": "https://github.com/octo/shop",
            "default_branch": "main",
            "stargazers_count": 42,
            "forks_count": 7,
            "license": {"spdx_id": "MIT"},
            "topics": ["shop"],
            "created_at": "2024-03-01T10:00:00Z",
            "pushed_at": "2026-12-20T10:00:00Z",
            "size": 10,
            "private": False,
            "visibility": "public",
        }

    def get_languages(self, ref: RepoRef) -> dict[str, int]:
        return {"Python": 900, "TypeScript": 100}

    def get_contributors(self, ref: RepoRef) -> list[dict]:
        self._maybe_fail("get_contributors")
        return [{"login": "ada", "commits": 40}, {"login": "grace", "commits": 1}]

    def get_branch_head(self, ref: RepoRef, branch: str) -> str:
        return SHA

    def get_tree(self, ref: RepoRef, commit_sha: str) -> tuple[list[TreeEntry], bool]:
        self._maybe_fail("get_tree")
        if commit_sha in self.broken:
            raise GitHubError("GitHub returned an unexpected error (500).")
        self.trees_read.append(commit_sha)
        files = self.versions.get(commit_sha, self.files)
        return [TreeEntry(path, len(str(data).encode())) for path, data in files.items()], False

    def download_tarball(self, ref: RepoRef, commit_sha: str, max_bytes: int) -> bytes:
        return make_tarball(self.versions.get(commit_sha, self.files))

    def list_releases(self, ref: RepoRef) -> list[dict]:
        self._maybe_fail("list_releases")
        return self.releases

    def get_commit_at(self, ref: RepoRef, branch: str, when: datetime) -> str | None:
        """One commit a year, named after it; none before 2025."""
        return f"commit-{when.year}" if when.year >= 2025 else None

    def list_pulls(self, ref: RepoRef, limit: int = 20) -> list[dict]:
        self._maybe_fail("list_pulls")
        return [self.pull]

    def get_pull(self, ref: RepoRef, number: int) -> dict:
        self._maybe_fail("get_pull")
        if number != self.pull["number"]:
            raise _not_found()
        return self.pull

    def get_pull_files(self, ref: RepoRef, number: int) -> list[dict]:
        return [
            {"filename": "app/auth.py", "status": "modified", "additions": 4, "deletions": 1},
            {
                "filename": "app/store.py",
                "previous_filename": "app/db.py",
                "status": "renamed",
                "additions": 0,
                "deletions": 0,
            },
        ]

    def search_issues(self, ref: RepoRef, labels: tuple[str, ...], limit: int = 30) -> list[dict]:
        self._maybe_fail("search_issues")
        return [
            issue
            for issue in self.issues
            if any(label["name"].lower() in labels for label in issue["labels"])
        ]

    def close(self) -> None:
        self.closed = True


class FakeEmbedder:
    """Deterministic stand-in for real embeddings: a normalized bag of character
    trigrams. Texts that share word parts ("token", "tokens", "verify_token") get
    similar vectors, which is enough to test semantic search without Voyage AI."""

    model = "fake-embedder"

    def __init__(self) -> None:
        self.calls: list[tuple[int, str]] = []

    def embed(self, texts: list[str], input_type: str) -> list[list[float]]:
        self.calls.append((len(texts), input_type))
        return [embed_words(text) for text in texts]


def embed_words(text: str) -> list[float]:
    from app.search import STOP_WORDS

    vector = [0.0] * EMBEDDING_DIMENSIONS
    for word in re.findall(r"[a-z]+", text.lower()):
        if word in STOP_WORDS or len(word) < 3:
            continue
        for i in range(len(word) - 2):
            bucket = int(hashlib.md5(word[i : i + 3].encode()).hexdigest(), 16)
            vector[bucket % EMBEDDING_DIMENSIONS] += 1.0
    norm = math.sqrt(sum(value * value for value in vector)) or 1.0
    return [value / norm for value in vector]


class FakeLLM:
    """Answers with fixed text and records every prompt it was sent."""

    context_chars = 40_000
    max_parallel = 2

    def __init__(self, text: str | None = None, error: Exception | None = None) -> None:
        self.text = text or (
            "Tokens are checked by `verify_token` [S1], which decodes the JWT [S1][S9].\n\n"
            "Assumption: the secret should come from configuration.\n\n"
            "Evidence: sufficient"
        )
        self.error = error
        self.calls: list[dict] = []

    def complete(self, system: str, messages: list[dict], max_tokens: int = 16_000):
        from app.llm import LLMResult

        self.calls.append({"system": system, "messages": messages})
        if self.error:
            raise self.error
        return LLMResult(
            text=self.text, model="fake-model", input_tokens=1200, output_tokens=80, latency_ms=5
        )
