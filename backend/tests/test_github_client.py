import base64
import io
import math
import random
import tarfile
import time
from datetime import UTC, datetime

import httpx
import pytest

from app.github_client import (
    GitHubClient,
    GitHubError,
    InvalidRepoUrl,
    OutOfTime,
    RepoRef,
    SnapshotFile,
    parse_repo_url,
)

# ---------------------------------------------------------------- URL parsing


@pytest.mark.parametrize(
    "value",
    [
        "https://github.com/expressjs/express",
        "https://github.com/expressjs/express.git",
        "http://github.com/expressjs/express/",
        "https://www.github.com/expressjs/express/tree/master/lib",
        "github.com/expressjs/express",
        "expressjs/express",
        "  expressjs/express  ",
    ],
)
def test_parse_repo_url_accepts_common_forms(value):
    assert parse_repo_url(value) == RepoRef("expressjs", "express")


@pytest.mark.parametrize(
    "value",
    [
        "",
        "express",
        "https://gitlab.com/expressjs/express",
        "https://github.com.evil.example/expressjs/express",
        "https://evil.example/github.com/expressjs/express",
        "ftp://github.com/expressjs/express",
        "javascript:alert(1)",
        "https://github.com/expressjs",
        "https://github.com/-bad/express",
        "https://github.com/expressjs/..",
        "a/b/c",
        "owner/repo name",
    ],
)
def test_parse_repo_url_rejects_everything_else(value):
    with pytest.raises(InvalidRepoUrl):
        parse_repo_url(value)


# ---------------------------------------------------------------- fake GitHub

REF = RepoRef("octo", "demo")
SHA = "a" * 40


def make_tarball(files: dict[str, bytes], top: str = f"octo-demo-{SHA[:7]}") -> bytes:
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as archive:
        for path, data in files.items():
            info = tarfile.TarInfo(f"{top}/{path}")
            info.size = len(data)
            archive.addfile(info, io.BytesIO(data))
        link = tarfile.TarInfo(f"{top}/link.py")
        link.type = tarfile.SYMTYPE
        link.linkname = "/etc/passwd"
        archive.addfile(link)
    return buffer.getvalue()


def fake_github(routes: dict, seen: list | None = None):
    """A client whose network is a dict of path -> httpx.Response (or exception)."""

    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        key = request.url.host + request.url.path
        result = routes.get(key)
        if result is None:
            return httpx.Response(404, json={"message": "Not Found"})
        if isinstance(result, Exception):
            raise result
        return result

    return GitHubClient(token="test-token", transport=httpx.MockTransport(handler))


def test_reads_metadata_branch_and_languages():
    client = fake_github(
        {
            "api.github.com/repos/octo/demo": httpx.Response(
                200, json={"default_branch": "main", "private": False, "visibility": "public"}
            ),
            "api.github.com/repos/octo/demo/commits": httpx.Response(200, json=[{"sha": SHA}]),
            "api.github.com/repos/octo/demo/languages": httpx.Response(200, json={"Python": 12}),
        }
    )

    assert client.get_repo(REF)["default_branch"] == "main"
    assert client.get_branch_head(REF, "main") == SHA
    assert client.get_languages(REF) == {"Python": 12}


def test_reads_contributors():
    def github(response):
        return fake_github({"api.github.com/repos/octo/demo/contributors": response})

    people = [{"login": "ada", "contributions": 12}, {"login": "bot[bot]", "contributions": 3}]

    assert github(httpx.Response(200, json=people)).get_contributors(REF) == [
        {"login": "ada", "commits": 12},
        {"login": "bot[bot]", "commits": 3},
    ]
    assert github(httpx.Response(204)).get_contributors(REF) == []  # no commits yet


def test_private_repositories_look_like_missing_ones():
    client = fake_github(
        {"api.github.com/repos/octo/demo": httpx.Response(200, json={"private": True})}
    )

    with pytest.raises(GitHubError) as error:
        client.get_repo(REF)

    assert error.value.status_code == 404


@pytest.mark.parametrize(
    ("response", "status", "words"),
    [
        (httpx.Response(404), 404, "not found"),
        (
            httpx.Response(
                403, headers={"x-ratelimit-remaining": "0", "x-ratelimit-reset": "1798000000"}
            ),
            429,
            "rate limit",
        ),
        (httpx.Response(403, headers={"retry-after": "60"}), 429, "limiting"),
        (httpx.Response(500), 502, "unexpected error"),
    ],
)
def test_github_errors_become_clear_messages(response, status, words):
    client = fake_github({"api.github.com/repos/octo/demo": response})

    with pytest.raises(GitHubError) as error:
        client.get_repo(REF)

    assert error.value.status_code == status
    assert words in error.value.message.lower()


def test_network_failures_become_clear_messages():
    client = fake_github({"api.github.com/repos/octo/demo": httpx.ConnectError("offline")})

    with pytest.raises(GitHubError, match="Couldn't reach GitHub"):
        client.get_repo(REF)


# ---------------------------------------------------------------- tarball


def tarball_routes(location: str, body: bytes) -> dict:
    return {
        f"api.github.com/repos/octo/demo/tarball/{SHA}": httpx.Response(
            302, headers={"location": location}
        ),
        f"codeload.github.com/octo/demo/legacy.tar.gz/{SHA}": httpx.Response(200, content=body),
    }


def test_follows_a_renamed_repository_but_only_within_github():
    def moved_to(location: str) -> httpx.Response:
        return httpx.Response(301, headers={"location": location})

    seen: list[httpx.Request] = []
    repo = {"full_name": "octo/new-name", "private": False}
    routes = {
        "api.github.com/repos/octo/demo": moved_to("https://api.github.com/repositories/7"),
        "api.github.com/repositories/7": httpx.Response(200, json=repo),
    }
    assert fake_github(routes, seen).get_repo(REF)["full_name"] == "octo/new-name"

    routes["api.github.com/repos/octo/demo"] = moved_to("https://api.github.com.evil.example/7")
    seen.clear()
    with pytest.raises(GitHubError):
        fake_github(routes, seen).get_repo(REF)
    assert len(seen) == 1  # the other host, and our token, were left alone


LOCATION = f"https://codeload.github.com/octo/demo/legacy.tar.gz/{SHA}"


def read_all(client: GitHubClient, deadline: float = math.inf) -> dict[str, bytes]:
    files = client.stream_files(REF, SHA, lambda file: True, deadline)
    return {file.path: data for file, data in files}


def test_reads_regular_files_and_keeps_the_token_from_the_download_host():
    files = {"src/app.py": b"print('hi')\n", "src/empty.py": b"", "z.bin": b"\0" * 200_000}
    seen: list[httpx.Request] = []
    client = fake_github(tarball_routes(LOCATION, make_tarball(files)), seen)

    assert read_all(client) == files  # and not link.py, a symbolic link
    api_call, download = seen
    assert api_call.headers["authorization"] == "Bearer test-token"
    assert "authorization" not in download.headers


def test_reads_only_the_wanted_files_but_names_them_all():
    body = make_tarball({"big.py": b"#" * 5_000, "small.py": b"x = 1\n"})
    client = fake_github(tarball_routes(LOCATION, body))

    files = list(client.stream_files(REF, SHA, lambda file: file.size < 1_000, math.inf))

    assert files == [
        (SnapshotFile("big.py", 5_000), None),
        (SnapshotFile("small.py", 6), b"x = 1\n"),
    ]


def test_refuses_redirects_to_other_hosts():
    client = fake_github(tarball_routes("https://evil.example/file.tar.gz", b""))

    with pytest.raises(GitHubError, match="unexpected download location"):
        read_all(client)


def test_a_download_stops_at_the_deadline():
    # Random bytes don't compress, so this arrives in several pieces.
    body = make_tarball({"a.py": b"a = 1\n", "big.bin": random.Random(0).randbytes(300_000)})
    client = fake_github(tarball_routes(LOCATION, body))

    files = client.stream_files(REF, SHA, lambda file: True, time.monotonic() + 0.2)
    first, data = next(files)
    assert (first.path, data) == ("a.py", b"a = 1\n")
    time.sleep(0.25)
    with pytest.raises(OutOfTime):
        list(files)


def test_a_broken_download_is_a_clear_error():
    body = make_tarball({"big.bin": random.Random(0).randbytes(300_000), "z.py": b"z = 1\n"})
    client = fake_github(tarball_routes(LOCATION, body[:100_000]))

    with pytest.raises(GitHubError, match="download from GitHub failed"):
        read_all(client)


def test_waits_and_asks_again_when_downloads_are_refused_for_a_moment(monkeypatch):
    pauses: list[float] = []
    monkeypatch.setattr("app.github_client.time.sleep", pauses.append)
    ready = httpx.Response(200, content=make_tarball({"a.py": b"a = 1\n"}))
    answers = [httpx.Response(429), ready, *(httpx.Response(429) for _ in range(3))]

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "api.github.com":
            return httpx.Response(302, headers={"location": LOCATION})
        return answers.pop(0)

    client = GitHubClient(transport=httpx.MockTransport(handler))
    assert read_all(client) == {"a.py": b"a = 1\n"}
    assert pauses == [3]

    with pytest.raises(GitHubError, match="Try again in a minute"):
        read_all(client)
    assert pauses == [3, 3, 12]


def test_the_sign_in_app_raises_the_limit_when_there_is_no_token():
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"Python": 12})

    client = GitHubClient(app=("app-id", "app-secret"), transport=httpx.MockTransport(handler))
    client.get_languages(REF)

    expected = "Basic " + base64.b64encode(b"app-id:app-secret").decode()
    assert seen[0].headers["authorization"] == expected


# ---------------------------------------------------------------- pull requests


def test_reads_the_files_of_a_large_pull_request_page_by_page():
    pages = []

    def handler(request: httpx.Request) -> httpx.Response:
        page = int(request.url.params["page"])
        pages.append(page)
        return httpx.Response(200, json=[{"filename": f"{page}-{n}.py"} for n in range(100)])

    client = GitHubClient(transport=httpx.MockTransport(handler))

    assert len(client.get_pull_files(REF, 5)) == 300
    assert pages == [1, 2, 3]  # and no further, however large it is


def test_searches_for_open_issues_nobody_took_with_any_of_the_labels():
    seen = []
    client = fake_github(
        {"api.github.com/search/issues": httpx.Response(200, json={"items": [{"number": 1}]})}, seen
    )

    assert client.search_issues(REF, ("good first issue", "easy")) == [{"number": 1}]
    assert seen[0].url.params["q"] == (
        'repo:octo/demo is:issue is:open no:assignee label:"good first issue","easy"'
    )


def test_a_repository_without_commits_is_reported_as_empty():
    empty = httpx.Response(409, json={"message": "Git Repository is empty."})
    client = fake_github({"api.github.com/repos/octo/demo/commits": empty})

    with pytest.raises(GitHubError, match="This repository is empty."):
        client.get_branch_head(REF, "main")


def test_reads_releases_and_the_commit_at_a_date():
    seen = []
    client = fake_github(
        {
            "api.github.com/repos/octo/demo/releases": httpx.Response(
                200, json=[{"tag_name": "v1"}]
            ),
            "api.github.com/repos/octo/demo/commits": httpx.Response(200, json=[]),
        },
        seen,
    )

    assert client.list_releases(REF) == [{"tag_name": "v1"}]  # a short page is the last one
    assert client.get_commit_at(REF, "main", datetime(2024, 3, 1, tzinfo=UTC)) is None
    assert seen[1].url.params["until"] == "2024-03-01T00:00:00Z"


def test_a_tag_with_a_slash_stays_one_part_of_the_address():
    seen = []
    client = fake_github({}, seen)
    with pytest.raises(GitHubError):
        next(client.stream_files(REF, "@octo/demo@1.0", bool, math.inf))
    assert seen[0].url.raw_path == b"/repos/octo/demo/tarball/%40octo%2Fdemo%401.0"
