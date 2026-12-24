import time

import pytest

from app.issue_files import guess_files, read_issue
from app.main import app
from app.providers import get_embedder, get_github_client
from tests.conftest import register
from tests.fakes import FakeGitHub

# ---------------------------------------------------------------- guessing files

PATHS = [
    "docs/cli.md",
    "src/shop/__init__.py",
    "src/shop/cli.py",
    "src/shop/db.py",
    "src/shop/orders/__init__.py",
    "tests/test_cli.py",
]
DEFINITIONS = {
    "save_order": {"src/shop/db.py"},
    "Session": {"src/shop/db.py"},
    "get": {"a.py", "b.py", "c.py", "d.py"},
}


def guess(title: str, body: str | None = None) -> list[tuple[str, str]]:
    files = guess_files(read_issue(title, body), PATHS, DEFINITIONS)
    return [(file["path"], file["reason"]) for file in files]


def test_finds_a_file_named_in_an_error_trace():
    trace = 'It crashes:\n```\nFile "/venv/site-packages/shop/cli.py", line 12, in main\n```'
    assert guess("Crash on start", trace) == [("src/shop/cli.py", "named in the issue")]
    link = "See https://github.com/octo/shop/blob/main/src/shop/db.py#L4"
    assert guess("Wrong total", link) == [("src/shop/db.py", "named in the issue")]


@pytest.mark.parametrize(
    "body", ["`save_order` loses rows", "It happens in save_order()", "Session.save_order is slow"]
)
def test_finds_the_file_that_defines_a_named_function(body):
    assert guess("Rows get lost", body)[0] == ("src/shop/db.py", "defines save_order")


def test_a_title_word_points_to_the_code_with_that_name_but_not_to_its_docs_or_test():
    assert guess("CLI ignores --debug") == [("src/shop/cli.py", "the title says cli")]


def test_stays_silent_rather_than_guess_from_weak_clues():
    assert guess("Please support Python 3.15") == []
    assert guess("It fails", None) == []
    assert guess("`get` is slow") == []  # defined in too many files to mean one of them
    assert guess("Import error", "in __init__.py") != []  # two files: both are worth a look
    assert guess("Question", "<!-- read src/shop/db.py first --> hello") == []


def test_a_long_hostile_text_is_read_quickly():
    started = time.perf_counter()
    for junk in ("a" * 20_000, "a." * 10_000, "a/" * 10_000, "`" * 20_000):
        guess(junk, junk)
    assert time.perf_counter() - started < 2


# ---------------------------------------------------------------- the endpoint


@pytest.fixture
def github(client):
    fake = FakeGitHub()
    app.dependency_overrides[get_github_client] = lambda: fake
    app.dependency_overrides[get_embedder] = lambda: None
    return fake


@pytest.fixture
def url(client, auth_headers, github):
    repo = client.post("/api/repositories", json={"url": "octo/shop"}, headers=auth_headers)
    return f"/api/repositories/{repo.json()['id']}/first-issues"


def test_lists_beginner_issues_with_the_files_they_are_about(client, auth_headers, url):
    found = client.get(url, headers=auth_headers).json()

    assert found["for_beginners"] is True
    [issue] = found["issues"]
    assert (issue["number"], issue["labels"]) == (12, ["Good First Issue", "bug"])
    assert issue["files"] == [{"path": "app/auth.py", "reason": "defines verify_token"}]


def test_offers_help_wanted_issues_when_none_are_for_beginners(client, auth_headers, url, github):
    github.issues[0]["labels"] = [{"name": "help wanted"}]
    found = client.get(url, headers=auth_headers).json()
    assert (found["for_beginners"], len(found["issues"])) == (False, 1)

    github.issues = []
    assert client.get(url, headers=auth_headers).json() == {"for_beginners": False, "issues": []}


def test_only_the_owner_can_list_issues_and_a_busy_github_is_reported(
    client, auth_headers, url, github
):
    assert client.get(url, headers=register(client, "other@example.com")).status_code == 404
    github.fail_at = "search_issues"
    assert client.get(url, headers=auth_headers).status_code == 429
