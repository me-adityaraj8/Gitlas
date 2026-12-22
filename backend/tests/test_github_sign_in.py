"""Sign-in with GitHub, against canned GitHub responses (no real requests)."""

import base64
import hashlib
from urllib.parse import parse_qs, urlparse

import httpx
import pytest

from app import providers
from app.github_oauth import GitHubOAuth
from app.main import app
from app.models import User
from app.providers import get_github_oauth
from tests.conftest import register

VERIFIER = "v" * 64
EMAILS = [
    {"email": "old@example.com", "primary": False, "verified": True},
    {"email": "Ada@Example.com", "primary": True, "verified": True},
]


def fake_github(seen=None, token=None, emails=None, status=200):
    """A GitHubOAuth whose GitHub always answers with these values."""

    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        if request.url.path == "/login/oauth/access_token":
            return httpx.Response(status, json=token or {"access_token": "gho_test"})
        if request.url.path == "/user/emails":
            return httpx.Response(200, json=EMAILS if emails is None else emails)
        return httpx.Response(200, json={"id": 583231, "login": "ada"})

    return GitHubOAuth(
        client_id="client-id",
        client_secret="client-secret",
        redirect_uri="http://localhost:5173/sign-in/github",
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )


@pytest.fixture
def github(client):
    """Call it with fake_github's options to choose what GitHub answers."""

    def use(**options):
        oauth = fake_github(**options)
        app.dependency_overrides[get_github_oauth] = lambda: oauth

    use()
    return use


def finish(client):
    return client.post("/api/auth/github", json={"code": "one-time-code", "verifier": VERIFIER})


def test_start_sends_the_browser_to_github_with_a_hash_of_the_verifier(client, github):
    body = client.get("/api/auth/github").json()

    url = urlparse(body["url"])
    query = {key: values[0] for key, values in parse_qs(url.query).items()}
    assert (url.hostname, url.path) == ("github.com", "/login/oauth/authorize")
    assert query["state"] == body["state"]
    assert query["scope"] == "user:email"
    assert query["redirect_uri"] == "http://localhost:5173/sign-in/github"
    digest = hashlib.sha256(body["verifier"].encode()).digest()
    assert query["code_challenge"] == base64.urlsafe_b64encode(digest).decode().rstrip("=")
    assert body["verifier"] not in body["url"]
    assert "client-secret" not in body["url"]


def test_first_sign_in_creates_an_account_and_later_ones_reuse_it(client, github, db):
    seen: list[httpx.Request] = []
    github(seen=seen)

    first = finish(client)
    # The email changed on GitHub; the id is what identifies the person.
    github(emails=[{"email": "new@example.com", "primary": True, "verified": True}])
    second = finish(client)

    assert first.status_code == 200
    assert first.json()["user"]["email"] == "ada@example.com"
    assert second.json()["user"]["id"] == first.json()["user"]["id"]
    user = db.query(User).one()
    assert (user.github_id, user.password_hash) == (583231, None)
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {second.json()['token']}"})
    assert me.status_code == 200
    sent = parse_qs(seen[0].content.decode())
    assert sent["code"] == ["one-time-code"]
    assert sent["code_verifier"] == [VERIFIER]


def test_does_not_take_over_a_password_account_with_the_same_email(client, github, db):
    register(client, "ada@example.com")

    response = finish(client)

    assert response.status_code == 409
    assert db.query(User).one().github_id is None


def test_a_github_account_cannot_be_opened_with_a_password(client, github):
    finish(client)

    response = client.post(
        "/api/auth/login", json={"email": "ada@example.com", "password": "anything at all"}
    )

    assert response.status_code == 401


@pytest.mark.parametrize(
    ("options", "status", "message"),
    [
        ({"token": {"error": "bad_verification_code"}}, 400, "expired"),
        ({"emails": []}, 400, "verified primary email"),
        ({"emails": [{**EMAILS[1], "verified": False}]}, 400, "verified primary email"),
        ({"status": 500}, 502, "GitHub didn't respond"),
    ],
)
def test_failures_explain_themselves_and_create_nothing(
    client, github, db, options, status, message
):
    github(**options)

    response = finish(client)

    assert response.status_code == status
    assert message in response.json()["detail"]
    assert db.query(User).count() == 0


def test_attempts_are_rate_limited(client, github):
    assert [finish(client).status_code for _ in range(11)] == [200] * 10 + [429]


def test_off_without_an_oauth_app(client):
    assert client.get("/api/auth/github").status_code == 503
    assert finish(client).status_code == 503


def test_needs_both_id_and_secret_and_returns_to_the_first_origin(monkeypatch):
    monkeypatch.setattr(providers.settings, "github_client_id", "client-id")
    assert get_github_oauth() is None

    monkeypatch.setattr(providers.settings, "github_client_secret", "client-secret")
    monkeypatch.setattr(
        providers.settings, "frontend_origins", "https://gitlas.example/,http://localhost:5173"
    )
    oauth = get_github_oauth()
    assert oauth is not None
    query = parse_qs(urlparse(oauth.start().url).query)
    assert query["redirect_uri"] == ["https://gitlas.example/sign-in/github"]
