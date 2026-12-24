import pytest

from app.main import app
from app.providers import get_embedder, get_github_client
from tests.conftest import register
from tests.fakes import FakeGitHub


@pytest.fixture
def github(client):
    fake = FakeGitHub()
    app.dependency_overrides[get_github_client] = lambda: fake
    app.dependency_overrides[get_embedder] = lambda: None
    return fake


@pytest.fixture
def pulls(client, auth_headers, github):
    """The address of the pull requests of a repository that was added."""
    repo = client.post("/api/repositories", json={"url": "octo/shop"}, headers=auth_headers)
    return f"/api/repositories/{repo.json()['id']}/pulls"


def test_reads_one_pull_request_and_the_files_it_changes(client, auth_headers, pulls, github):
    github.closed = False
    pull = client.get(f"{pulls}/7", headers=auth_headers).json()

    assert (pull["title"], pull["author"], pull["state"]) == (
        "Check the token's age",
        "ada",
        "merged",
    )
    assert [(file["path"], file["previous_path"]) for file in pull["files"]] == [
        ("app/auth.py", None),
        ("app/store.py", "app/db.py"),
    ]
    assert github.closed


def test_lists_open_pull_requests_even_from_a_deleted_account(client, auth_headers, pulls, github):
    github.pull["user"] = None

    listed = client.get(pulls, headers=auth_headers).json()

    assert [(pull["number"], pull["author"]) for pull in listed] == [(7, "ghost")]


def test_says_which_pull_request_does_not_exist(client, auth_headers, pulls):
    response = client.get(f"{pulls}/99", headers=auth_headers)

    assert response.status_code == 404
    assert response.json()["detail"] == "octo/shop has no pull request #99."
    assert client.get(f"{pulls}/0", headers=auth_headers).status_code == 422


@pytest.mark.parametrize(("method", "path"), [("list_pulls", ""), ("get_pull", "/7")])
def test_passes_on_what_github_says_when_it_is_busy(
    client, auth_headers, pulls, github, method, path
):
    github.fail_at = method

    response = client.get(pulls + path, headers=auth_headers)

    assert response.status_code == 429
    assert "rate limit" in response.json()["detail"]


def test_only_the_owner_can_check_pull_requests(client, pulls):
    other = register(client, "other@example.com")

    assert client.get(pulls, headers=other).status_code == 404
    assert client.get(f"{pulls}/7", headers=other).status_code == 404
    assert client.get(f"{pulls}/7").status_code == 401
