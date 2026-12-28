import math
from datetime import UTC, datetime, timedelta
from threading import Event, current_thread

import pytest
from sqlalchemy import func, select

from app import file_filter, github_client, indexing
from app.config import settings
from app.embeddings import EmbeddingError
from app.main import app
from app.models import Chunk, Repository
from app.providers import get_embedder, get_github_client
from tests.conftest import register
from tests.fakes import SHA, FakeEmbedder, FakeGitHub


@pytest.fixture
def github(client):
    fake = FakeGitHub()
    app.dependency_overrides[get_github_client] = lambda: fake
    app.dependency_overrides[get_embedder] = lambda: None
    return fake


@pytest.fixture
def embedder(client):
    fake = FakeEmbedder()
    app.dependency_overrides[get_embedder] = lambda: fake
    return fake


def add_repo(client, headers, url="https://github.com/octo/shop"):
    return client.post("/api/repositories", json={"url": url}, headers=headers)


def test_adding_a_repository_indexes_it_in_the_background(client, auth_headers, github, db):
    response = add_repo(client, auth_headers)

    assert response.status_code == 202
    assert response.json()["status"] == "queued"
    # TestClient runs background tasks before returning, so indexing is done here.
    repo = client.get(f"/api/repositories/{response.json()['id']}", headers=auth_headers).json()
    assert repo["status"] == "ready"
    assert repo["full_name"] == "octo/shop"
    assert repo["commit_sha"] == SHA
    assert repo["stars"] == 42
    # Skipped: .env, node_modules, the PNG and the empty __init__.py
    assert repo["files_indexed"] == 7
    assert repo["files_skipped"] == 4
    assert repo["chunks_total"] > 0
    assert repo["warning"] is None
    assert github.closed
    chunks = db.scalar(select(func.count()).select_from(Chunk))
    assert chunks == repo["chunks_total"]


def test_a_new_repository_is_indexed_while_github_still_says_its_size_is_zero(
    client, auth_headers, github, monkeypatch
):
    details = {**github.get_repo(github_client.RepoRef("octo", "shop")), "size": 0}
    monkeypatch.setattr(github, "get_repo", lambda ref: details)

    repo_id = add_repo(client, auth_headers).json()["id"]

    repo = client.get(f"/api/repositories/{repo_id}", headers=auth_headers).json()
    assert (repo["status"], repo["error"]) == ("ready", None)


def test_a_very_large_repository_keeps_its_code_and_leaves_tests_out_first(
    client, auth_headers, github, db, monkeypatch
):
    github.files = {
        "tests/test_shop.py": "def test_total(): ...\n",
        "examples/demo.py": "import shop\n",
        "src/shop/deep/price.py": "PRICE = 1\n",
        "README.md": "# Shop\n",
    }
    monkeypatch.setattr(settings, "max_repo_files", 2)
    during = []

    def decode_source(data):  # by now the files are known, and the user is told
        during.append(db.scalar(select(Repository.warning)))
        return file_filter.decode_source(data)

    monkeypatch.setattr(indexing, "decode_source", decode_source)

    repo_id = add_repo(client, auth_headers).json()["id"]

    repo = client.get(f"/api/repositories/{repo_id}", headers=auth_headers).json()
    files = client.get(f"/api/repositories/{repo_id}/files", headers=auth_headers).json()
    assert {file["path"] for file in files} == {"README.md", "src/shop/deep/price.py"}
    assert repo["warning"] == (
        "This repository is very large: its 2 main files were indexed, 2 others were left out."
    )
    assert repo["insights"]["skipped"] == {indexing.OVER_LIMITS: 2}
    assert during[0] == (
        "This is a very large repository, so Gitlas is indexing its 2 most important files."
    )


def test_only_the_best_files_of_a_huge_repository_stay_in_memory(github, monkeypatch):
    # In a tarball files come in alphabetical order: here the main code comes last.
    github.files = {f"docs/{n:03}.md": f"# Page {n}\n" for n in range(50)}
    github.files |= {f"tests/test_{n:03}.py": f"n = {n}\n" for n in range(50)}
    github.files |= {"zebra/main.py": "import zebra.core\n", "zebra/core.py": "STRIPES = 9\n"}
    monkeypatch.setattr(settings, "max_repo_files", 3)
    ref = github_client.RepoRef("octo", "shop")

    entries, contents, complete = indexing.read_snapshot(github, ref, "main", math.inf)

    assert (len(entries), complete) == (102, True)
    assert len(contents) <= 6
    selected, _ = indexing.select_files(entries)
    assert set(selected) == {"zebra/core.py", "zebra/main.py", "docs/000.md"}
    assert set(selected) <= set(contents)


def test_a_download_that_runs_out_of_time_is_indexed_in_part(client, auth_headers, github):
    github.stops_after = 3  # README.md, an empty file, app/main.py

    repo_id = add_repo(client, auth_headers).json()["id"]

    repo = client.get(f"/api/repositories/{repo_id}", headers=auth_headers).json()
    assert (repo["status"], repo["files_indexed"]) == ("ready", 2)
    assert repo["warning"] == (
        "This repository is very large: its 2 main files were indexed, the rest was left out."
    )


def test_insights_and_architecture_are_computed(client, auth_headers, github):
    repo_id = add_repo(client, auth_headers).json()["id"]

    repo = client.get(f"/api/repositories/{repo_id}", headers=auth_headers).json()
    architecture = client.get(
        f"/api/repositories/{repo_id}/architecture", headers=auth_headers
    ).json()

    insights = repo["insights"]
    assert insights["languages"][0]["language"] == "python"
    assert insights["entry_points"][0] == {
        "path": "app/main.py",
        "reason": "creates the FastAPI app",
    }
    assert insights["skipped"]["may contain secrets"] == 1
    most_imported = {item["path"] for item in architecture["most_imported"]}
    assert {"app/auth.py", "app/db.py", "web/src/orders.ts"} <= most_imported
    assert {"name": "fastapi", "files": 1} in architecture["packages"]


def test_list_carries_the_main_folders_of_each_repository(client, auth_headers, github):
    add_repo(client, auth_headers)
    repo = client.get("/api/repositories", headers=auth_headers).json()[0]
    detail = client.get(f"/api/repositories/{repo['id']}", headers=auth_headers).json()
    assert repo["folders"] == detail["insights"]["folders"]
    assert sum(folder["files"] for folder in repo["folders"]) == repo["files_indexed"]


def test_files_list_and_content_with_imports(client, auth_headers, github):
    repo_id = add_repo(client, auth_headers).json()["id"]

    files = client.get(f"/api/repositories/{repo_id}/files", headers=auth_headers).json()
    auth = client.get(
        f"/api/repositories/{repo_id}/files/content",
        params={"path": "app/auth.py"},
        headers=auth_headers,
    ).json()

    paths = [file["path"] for file in files]
    assert "app/main.py" in paths
    assert ".env" not in paths
    assert auth["imported_by"] == ["app/main.py"]
    assert auth["packages"] == ["jwt"]
    assert auth["content"].startswith("import hashlib")
    assert auth["github_url"] == f"https://github.com/octo/shop/blob/{SHA}/app/auth.py"


def test_graph_lists_code_files_with_roles_and_imports(client, auth_headers, github):
    repo_id = add_repo(client, auth_headers).json()["id"]

    graph = client.get(f"/api/repositories/{repo_id}/graph", headers=auth_headers).json()

    files = {file["path"]: file for file in graph["files"]}
    assert graph["commit_sha"] == SHA
    assert files["app/main.py"]["imports"] == ["app/auth.py", "app/db.py"]
    assert files["app/main.py"]["role"] == "library"
    assert all(path.endswith((".py", ".ts", ".tsx", ".js")) for path in files)


def test_unknown_file_paths_are_404(client, auth_headers, github):
    repo_id = add_repo(client, auth_headers).json()["id"]

    for path in ["../../etc/passwd", ".env", "missing.py"]:
        response = client.get(
            f"/api/repositories/{repo_id}/files/content",
            params={"path": path},
            headers=auth_headers,
        )
        assert response.status_code == 404


def test_a_repository_is_ready_before_its_embeddings_are_made(
    client, auth_headers, github, embedder, db
):
    seen = []
    embed = embedder.embed

    def embed_and_look(texts, input_type):
        db.expire_all()
        seen.append(db.scalar(select(Repository.status)))
        return embed(texts, input_type)

    embedder.embed = embed_and_look
    add_repo(client, auth_headers)

    assert seen
    assert set(seen) == {"ready"}


def test_a_long_embedding_job_never_blocks_a_restart(monkeypatch):
    started, release, threads = Event(), Event(), []

    def slow_job(repository_id, embedder):
        threads.append(current_thread())
        started.set()
        release.wait(5)

    monkeypatch.setattr(indexing, "embed_repository", slow_job)
    indexing.start_embedding(1, FakeEmbedder())  # returns while the job is still running

    assert started.wait(5)
    assert threads[0].daemon  # Python doesn't wait for daemon threads when it exits
    release.set()


def test_failed_embeddings_dont_bother_the_reader(client, auth_headers, github, embedder):
    def refuse(texts, input_type):
        raise EmbeddingError("Voyage AI's rate limit was reached")

    embedder.embed = refuse
    repo_id = add_repo(client, auth_headers).json()["id"]

    repo = client.get(f"/api/repositories/{repo_id}", headers=auth_headers).json()
    assert (repo["status"], repo["warning"], repo["chunks_embedded"]) == ("ready", None, 0)


def test_known_code_is_not_embedded_twice(client, auth_headers, github, embedder, db):
    repo_id = add_repo(client, auth_headers).json()["id"]
    embedder.calls.clear()

    client.post(f"/api/repositories/{repo_id}/reindex", headers=auth_headers)
    other = add_repo(client, register(client, "grace@example.com")).json()

    assert embedder.calls == []  # the same code has the same vectors
    assert db.scalar(select(func.count()).where(Chunk.embedding.is_(None))) == 0
    copy = db.get(Repository, other["id"])
    assert copy.chunks_embedded == copy.chunks_total


def test_missing_contributors_dont_stop_indexing(client, auth_headers, github):
    github.fail_at = "get_contributors"

    repo_id = add_repo(client, auth_headers).json()["id"]

    repo = client.get(f"/api/repositories/{repo_id}", headers=auth_headers).json()
    assert repo["status"] == "ready"
    assert repo["insights"]["github"]["contributors"] == []


def test_embeddings_are_stored_when_an_embedder_is_configured(
    client, auth_headers, github, embedder, db
):
    repo_id = add_repo(client, auth_headers).json()["id"]

    repo = client.get(f"/api/repositories/{repo_id}", headers=auth_headers).json()

    assert repo["warning"] is None
    assert repo["chunks_embedded"] == repo["chunks_total"]
    assert all(input_type == "document" for _, input_type in embedder.calls)
    missing = db.scalar(select(func.count()).where(Chunk.embedding.is_(None)))
    assert missing == 0


def test_invalid_urls_and_missing_repositories_are_rejected(client, auth_headers, github):
    invalid = add_repo(client, auth_headers, "https://gitlab.com/octo/shop")
    missing = add_repo(client, auth_headers, "octo/nope")

    assert invalid.status_code == 422
    assert "github.com" in invalid.json()["detail"]
    assert missing.status_code == 404
    assert "not found" in missing.json()["detail"].lower()


def test_duplicates_are_rejected_regardless_of_capitalization(client, auth_headers, github):
    assert add_repo(client, auth_headers).status_code == 202

    duplicate = add_repo(client, auth_headers, "OCTO/Shop")

    assert duplicate.status_code == 409
    assert "already added" in duplicate.json()["detail"]


def test_indexing_failures_are_recorded_with_a_clear_message(client, auth_headers, github):
    github.fail_at = "stream_files"

    repo_id = add_repo(client, auth_headers).json()["id"]

    repo = client.get(f"/api/repositories/{repo_id}", headers=auth_headers).json()
    assert repo["status"] == "failed"
    assert "rate limit" in repo["error"]


def test_reindex_replaces_the_previous_index(client, auth_headers, github, db):
    repo_id = add_repo(client, auth_headers).json()["id"]
    first_count = db.scalar(select(func.count()).select_from(Chunk))

    response = client.post(f"/api/repositories/{repo_id}/reindex", headers=auth_headers)

    assert response.status_code == 202
    assert db.scalar(select(func.count()).select_from(Chunk)) == first_count


def test_one_indexing_job_at_a_time(client, auth_headers, github, db):
    repo_id = add_repo(client, auth_headers).json()["id"]
    db.query(Repository).filter_by(id=repo_id).update({"status": "indexing"})
    db.commit()

    again = client.post(f"/api/repositories/{repo_id}/reindex", headers=auth_headers)

    assert again.status_code == 409


def test_notes_are_saved(client, auth_headers, github):
    repo_id = add_repo(client, auth_headers).json()["id"]

    saved = client.put(
        f"/api/repositories/{repo_id}/notes",
        json={"notes": "Start with app/main.py"},
        headers=auth_headers,
    )

    assert saved.status_code == 200
    assert saved.json()["notes"] == "Start with app/main.py"


def test_users_cannot_see_each_others_repositories(client, auth_headers, github):
    repo_id = add_repo(client, auth_headers).json()["id"]
    other = register(client, "grace@example.com")

    assert client.get("/api/repositories", headers=other).json() == []
    for url in [
        f"/api/repositories/{repo_id}",
        f"/api/repositories/{repo_id}/files",
        f"/api/repositories/{repo_id}/architecture",
        f"/api/repositories/{repo_id}/graph",
    ]:
        assert client.get(url, headers=other).status_code == 404
    assert client.delete(f"/api/repositories/{repo_id}", headers=other).status_code == 404


def test_delete_removes_everything(client, auth_headers, github, db):
    repo_id = add_repo(client, auth_headers).json()["id"]

    assert client.delete(f"/api/repositories/{repo_id}", headers=auth_headers).status_code == 204

    assert client.get(f"/api/repositories/{repo_id}", headers=auth_headers).status_code == 404
    assert db.scalar(select(func.count()).select_from(Chunk)) == 0


def test_interrupted_jobs_are_marked_failed_at_startup(client, auth_headers, github, db):
    from app.indexing import recover_interrupted_jobs

    repo_id = add_repo(client, auth_headers).json()["id"]
    db.query(Repository).filter_by(id=repo_id).update({"status": "indexing"})
    db.commit()

    assert recover_interrupted_jobs(db) == 1
    db.expire_all()
    assert db.get(Repository, repo_id).status == "failed"


def test_a_job_the_host_cut_off_fails_by_its_age(client, auth_headers, github, db, monkeypatch):
    monkeypatch.setattr(settings, "job_seconds", 300)
    repo_id = add_repo(client, auth_headers).json()["id"]
    url = f"/api/repositories/{repo_id}"

    def set_age(seconds: int) -> None:
        changed = datetime.now(UTC) - timedelta(seconds=seconds)
        db.query(Repository).filter_by(id=repo_id).update(
            {"status": "indexing", "updated_at": changed}
        )
        db.commit()

    set_age(200)  # another copy of the server may still be working on it
    assert client.get(url, headers=auth_headers).json()["status"] == "indexing"
    set_age(400)
    assert client.get(url, headers=auth_headers).json()["status"] == "failed"
