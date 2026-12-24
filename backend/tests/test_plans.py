"""Plans: what each one allows, what counts as used, and the early-access list."""

from dataclasses import replace
from datetime import timedelta

import pytest
from sqlalchemy import select, update

from app.main import app
from app.models import Repository, Usage, User
from app.plans import PLANS
from app.providers import get_embedder, get_github_client, get_llm
from app.usage import start_of_month, start_of_today
from tests.conftest import register
from tests.fakes import FakeGitHub, FakeLLM
from tests.test_wiki import FakeWikiLLM


@pytest.fixture
def add_repo(client, auth_headers):
    """Add octo/shop. With a wiki model, its wiki is written too."""

    def add(llm=None):
        app.dependency_overrides[get_github_client] = lambda: FakeGitHub()
        app.dependency_overrides[get_embedder] = lambda: None
        app.dependency_overrides[get_llm] = lambda: llm
        return client.post("/api/repositories", json={"url": "octo/shop"}, headers=auth_headers)

    return add


def limit(monkeypatch, plan="free", **limits):
    monkeypatch.setitem(PLANS, plan, replace(PLANS[plan], **limits))


def usage(client, headers):
    return client.get("/api/usage", headers=headers).json()


def ask(client, headers, repo_id):
    app.dependency_overrides[get_llm] = lambda: FakeLLM()
    return client.post(
        "/api/conversations",
        json={"repository_id": repo_id, "question": "How are tokens verified?"},
        headers=headers,
    )


def test_a_new_account_is_on_the_free_plan(client, auth_headers):
    assert usage(client, auth_headers) == {
        "plan": "free",
        "early_access": False,
        "questions_today": 0,
        "questions_per_day": 10,
        "questions_left": 10,
        "wikis_this_month": 0,
        "wikis_per_month": 5,
        "credits_used": 0,
        "credits_per_month": None,
        "repositories": 0,
        "repositories_max": 5,
        "bytes_stored": 0,
        "bytes_stored_max": 100_000_000,
        "max_repo_files": 5_000,
        "max_repo_bytes": 30_000_000,
    }


def test_the_daily_question_limit(client, auth_headers, add_repo, monkeypatch, db):
    limit(monkeypatch, questions_per_day=1)
    repo_id = add_repo().json()["id"]

    first = ask(client, auth_headers, repo_id)
    second = ask(client, auth_headers, repo_id)

    assert (first.status_code, second.status_code) == (201, 429)
    assert "today's 1 questions" in second.json()["detail"]
    after = usage(client, auth_headers)
    assert (after["questions_today"], after["questions_left"]) == (1, 0)

    # The next day there are questions again.
    db.execute(update(Usage).values(created_at=start_of_today() - timedelta(seconds=1)))
    db.commit()
    assert usage(client, auth_headers)["questions_left"] == 1


def test_deleting_the_work_does_not_give_it_back(client, auth_headers, add_repo):
    repo_id = add_repo(FakeWikiLLM()).json()["id"]
    ask(client, auth_headers, repo_id)

    client.delete(f"/api/repositories/{repo_id}", headers=auth_headers)

    after = usage(client, auth_headers)
    assert (after["questions_today"], after["wikis_this_month"]) == (1, 1)
    assert (after["repositories"], after["bytes_stored"]) == (0, 0)


def test_a_guide_counts_as_a_question(client, auth_headers, add_repo):
    repo_id = add_repo().json()["id"]
    app.dependency_overrides[get_llm] = lambda: FakeLLM()

    assert client.post(f"/api/repositories/{repo_id}/guide", headers=auth_headers).is_success

    assert usage(client, auth_headers)["questions_today"] == 1


def test_a_wiki_counts_once_however_often_its_missing_pages_are_tried(
    client, auth_headers, add_repo, monkeypatch
):
    limit(monkeypatch, wikis_per_month=1)
    repo_id = add_repo(FakeWikiLLM(fail_titles=("Web client",))).json()["id"]
    assert usage(client, auth_headers)["wikis_this_month"] == 1

    app.dependency_overrides[get_llm] = lambda: FakeWikiLLM()
    again = client.post(f"/api/repositories/{repo_id}/wiki", headers=auth_headers)

    assert again.status_code == 202  # the plan is used up, but this wiki is already counted
    assert usage(client, auth_headers)["wikis_this_month"] == 1


def test_without_wikis_left_indexing_still_works_and_asking_for_one_explains_why(
    client, auth_headers, add_repo, monkeypatch, db
):
    limit(monkeypatch, wikis_per_month=1)
    db.add(Usage(user_id=db.scalar(select(User.id)), kind="wiki", credits=10))
    db.commit()

    repo_id = add_repo(FakeWikiLLM()).json()["id"]

    repo = client.get(f"/api/repositories/{repo_id}", headers=auth_headers).json()
    assert (repo["status"], repo["warning"]) == ("ready", None)
    wiki_url = f"/api/repositories/{repo_id}/wiki"
    assert client.get(wiki_url, headers=auth_headers).status_code == 404
    refused = client.post(wiki_url, headers=auth_headers)
    assert refused.status_code == 429
    assert "this month's 1 wikis" in refused.json()["detail"]

    # Next month it can be written.
    db.execute(update(Usage).values(created_at=start_of_month() - timedelta(seconds=1)))
    db.commit()
    assert client.post(wiki_url, headers=auth_headers).status_code == 202


def test_repositories_over_the_limit_stay_but_no_more_can_be_added(
    client, auth_headers, add_repo, db
):
    user_id = db.scalar(select(User.id))
    for number in range(6):
        db.add(
            Repository(
                user_id=user_id,
                owner="octo",
                name=f"old-{number}",
                html_url=f"https://github.com/octo/old-{number}",
                default_branch="main",
                status="ready",
            )
        )
    db.commit()

    refused = add_repo()

    assert refused.status_code == 409
    assert refused.json()["detail"] == (
        "Your plan holds 5 repositories and you have 6. Delete 2 to add another."
    )
    repos = client.get("/api/repositories", headers=auth_headers).json()
    assert len(repos) == 6
    again = client.post(f"/api/repositories/{repos[0]['id']}/reindex", headers=auth_headers)
    assert again.status_code == 202


def test_no_repository_can_be_added_when_the_storage_is_full(
    client, auth_headers, add_repo, monkeypatch
):
    add_repo()
    stored = usage(client, auth_headers)["bytes_stored"]
    assert stored > 0
    limit(monkeypatch, bytes_stored=stored)

    refused = client.post("/api/repositories", json={"url": "octo/two"}, headers=auth_headers)

    assert refused.status_code == 409
    assert "of code your plan stores" in refused.json()["detail"]


def test_pro_counts_credits(client, auth_headers, add_repo, monkeypatch, db):
    limit(monkeypatch, plan="pro", credits_per_month=11)
    db.execute(update(User).values(plan="pro"))
    db.commit()

    repo_id = add_repo(FakeWikiLLM()).json()["id"]  # the wiki takes 10
    first = ask(client, auth_headers, repo_id)
    second = ask(client, auth_headers, repo_id)

    assert (first.status_code, second.status_code) == (201, 429)
    assert "this month's 11 credits" in second.json()["detail"]
    after = usage(client, auth_headers)
    assert (after["plan"], after["credits_used"], after["credits_per_month"]) == ("pro", 11, 11)
    assert (after["questions_per_day"], after["wikis_per_month"]) == (None, None)
    assert after["questions_left"] == 0


def test_asking_for_early_access_changes_nothing_else(client, auth_headers, db):
    before = usage(client, auth_headers)

    asked = client.put("/api/early-access", json={"wanted": True}, headers=auth_headers).json()
    first_date = db.scalar(select(User.early_access_at))
    client.put("/api/early-access", json={"wanted": True}, headers=auth_headers)
    db.expire_all()

    assert asked == {**before, "early_access": True}
    assert db.scalar(select(User.early_access_at)) == first_date
    other = register(client, email="grace@example.com")
    assert usage(client, other)["early_access"] is False

    left = client.put("/api/early-access", json={"wanted": False}, headers=auth_headers).json()
    assert left == before


def test_early_access_needs_an_account(client):
    assert client.put("/api/early-access", json={"wanted": True}).status_code == 401
