from datetime import UTC, datetime

import pytest
from sqlalchemy import select, update

from app.db import SessionLocal
from app.github_client import RepoRef
from app.main import app
from app.models import Snapshot
from app.providers import get_embedder, get_github_client
from app.timeline import MOMENTS, fill_timeline, pick_moments, recover_interrupted_timelines
from tests.conftest import register
from tests.fakes import FakeGitHub

REF = RepoRef("octo", "shop")
TODAY = datetime(2026, 12, 25, tzinfo=UTC)


def release(tag: str, date: str, **extra) -> dict:
    return {
        "tag_name": tag,
        "published_at": f"{date}T10:00:00Z",
        "draft": False,
        "prerelease": False,
        **extra,
    }


# ---------------------------------------------------------------- choosing moments


def labels(releases: list[dict], until: datetime = TODAY) -> list[str]:
    github = FakeGitHub()
    github.releases = releases
    return [moment.label for moment in pick_moments(github, REF, "main", until)]


def test_leaves_out_fixes_to_old_versions_and_previews():
    assert labels(
        [
            release("v2.1", "2024-06-01"),
            release("v1.0.9", "2024-05-01"),  # a fix to 1.0, after 2.0 came out
            release("v2.0", "2024-04-01"),
            release("v2.0-rc1", "2024-03-01", prerelease=True),
            release("v1.1", "2024-02-01"),
            release("v1.0", "2024-01-01"),
        ]
    ) == ["v1.0", "v1.1", "v2.0", "v2.1"]


def test_spreads_the_stops_over_time_not_over_releases():
    early = [release(f"v1.{n}", f"2020-{n:02}-01") for n in range(1, 7)]
    busy_month = [release(f"v2.{n}", f"2026-11-{n:02}") for n in range(1, 29)]
    chosen = labels(early + busy_month)
    assert chosen[0] == "v1.1"
    assert chosen[-1] == "v2.28"
    assert len(chosen) <= MOMENTS
    assert len([label for label in chosen if label.startswith("v2")]) <= 2


def test_stops_at_the_indexed_commit():
    releases = [release(f"v{n}", f"202{n}-01-01") for n in range(1, 7)]
    assert labels(releases, until=datetime(2024, 6, 1, tzinfo=UTC)) == ["v1", "v2", "v3", "v4"]


def test_uses_dates_when_there_are_too_few_releases():
    github = FakeGitHub()  # created on 1 March 2024, with commits from 2025 on
    github.releases = [release("v1", "2025-01-01")]
    moments = pick_moments(github, REF, "main", TODAY)
    assert [moment.ref for moment in moments] == ["commit-2025", "commit-2026"]
    assert moments[0].label == f"{moments[0].date.day} {moments[0].date:%b %Y}"


# ---------------------------------------------------------------- recording and reading


@pytest.fixture
def github(client):
    fake = FakeGitHub()
    fake.releases = [release(f"v{n}", f"202{n}-01-01") for n in range(1, 5)]
    fake.versions = {
        "v1": {"app/main.py": "print('hi')\n"},
        "v2": {"app/main.py": "import app.db\n", "app/db.py": "ORDERS = []\n"},
    }
    app.dependency_overrides[get_github_client] = lambda: fake
    app.dependency_overrides[get_embedder] = lambda: None
    return fake


@pytest.fixture
def url(client, auth_headers, github):
    repo = client.post("/api/repositories", json={"url": "octo/shop"}, headers=auth_headers)
    github.trees_read.clear()
    return f"/api/repositories/{repo.json()['id']}/timeline"


def test_records_each_moment_and_serves_its_graph(client, auth_headers, url, github):
    assert client.get(url, headers=auth_headers).json() == {"running": False, "moments": []}

    started = client.post(url, headers=auth_headers)
    assert started.status_code == 202
    assert started.json()["running"] is True

    timeline = client.get(url, headers=auth_headers).json()
    assert timeline["running"] is False
    assert [(m["label"], m["status"]) for m in timeline["moments"]] == [
        ("v1", "ready"),
        ("v2", "ready"),
        ("v3", "ready"),
        ("v4", "ready"),
    ]
    second = client.get(f"{url}/{timeline['moments'][1]['id']}", headers=auth_headers).json()
    assert second == [
        {"path": "app/db.py", "role": "library", "imports": []},
        {"path": "app/main.py", "role": "library", "imports": ["app/db.py"]},
    ]
    assert github.closed


def test_a_version_that_fails_can_be_tried_again_without_redoing_the_rest(
    client, auth_headers, url, github
):
    github.broken = {"v3"}
    client.post(url, headers=auth_headers)
    moments = client.get(url, headers=auth_headers).json()["moments"]
    assert [m["status"] for m in moments] == ["ready", "ready", "failed", "ready"]
    assert client.get(f"{url}/{moments[2]['id']}", headers=auth_headers).status_code == 404

    github.broken = set()
    github.trees_read.clear()
    client.post(url, headers=auth_headers)
    moments = client.get(url, headers=auth_headers).json()["moments"]
    assert [m["status"] for m in moments] == ["ready"] * 4
    assert github.trees_read == ["v3"]


def test_a_second_click_does_not_start_a_second_job(client, auth_headers, url, github):
    client.post(url, headers=auth_headers)
    with SessionLocal() as db:
        db.execute(update(Snapshot).where(Snapshot.label == "v1").values(status="waiting"))
        db.commit()
    github.trees_read.clear()
    assert client.post(url, headers=auth_headers).json()["running"] is True
    assert github.trees_read == []


def test_no_version_is_started_after_the_deadline(client, auth_headers, url, github):
    client.post(url, headers=auth_headers)
    repository_id = int(url.split("/")[3])
    with SessionLocal() as db:
        db.execute(update(Snapshot).values(status="waiting"))
        db.commit()
        github.trees_read.clear()
        fill_timeline(repository_id, github, deadline=0)
        assert set(db.scalars(select(Snapshot.status))) == {"failed"}
    assert github.trees_read == []


def test_moments_left_by_a_stopped_server_are_marked_failed(client, auth_headers, url):
    client.post(url, headers=auth_headers)
    with SessionLocal() as db:
        db.execute(update(Snapshot).where(Snapshot.label == "v1").values(status="waiting"))
        db.commit()
        assert recover_interrupted_timelines(db, idle_seconds=300) == 0  # it may still be running
        assert recover_interrupted_timelines(db) == 1


def test_only_the_owner_can_use_it_and_a_busy_github_is_reported(client, auth_headers, url, github):
    client.post(url, headers=auth_headers)
    moment = client.get(url, headers=auth_headers).json()["moments"][0]["id"]
    other = register(client, "other@example.com")
    assert client.get(url, headers=other).status_code == 404
    assert client.post(url, headers=other).status_code == 404
    assert client.get(f"{url}/{moment}", headers=other).status_code == 404

    github.fail_at = "list_releases"
    assert client.post(url, headers=auth_headers).status_code == 429
