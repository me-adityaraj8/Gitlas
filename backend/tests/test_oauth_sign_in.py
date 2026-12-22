"""Sign-in with GitHub and Google, against canned responses (no real requests)."""

import base64
import hashlib
from urllib.parse import parse_qs, urlparse

import httpx
import pytest

from app import providers
from app.main import app
from app.models import User
from app.oauth import GitHubOAuth, GoogleOAuth
from app.providers import get_oauth_clients
from tests.conftest import register

VERIFIER = "v" * 64
BOTH = pytest.mark.parametrize("provider", ["github", "google"])
IDS = {"github": 583231, "google": "110248495921238986420"}


def fake_oauth(seen=None, token=None, email="Ada@Example.com", verified=True, status=200):
    """Both clients, with a GitHub and a Google that always answer with these values."""

    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        path = request.url.path
        if path in ("/login/oauth/access_token", "/token"):
            return httpx.Response(status, json=token or {"access_token": "test-access-token"})
        assert request.headers["authorization"] == "Bearer test-access-token"
        if path == "/user":
            return httpx.Response(200, json={"id": IDS["github"], "login": "ada"})
        if path == "/user/emails":
            old = {"email": "old@example.com", "primary": False, "verified": True}
            return httpx.Response(
                200, json=[old, {"email": email, "primary": True, "verified": verified}]
            )
        assert path == "/v1/userinfo"
        return httpx.Response(
            200, json={"sub": IDS["google"], "email": email, "email_verified": verified}
        )

    return {
        name: client(
            "client-id",
            "client-secret",
            redirect_uri=f"http://localhost:5173/sign-in/{name}",
            transport=httpx.MockTransport(handler),
        )
        for name, client in (("github", GitHubOAuth), ("google", GoogleOAuth))
    }


@pytest.fixture
def oauth(client):
    """Call it with fake_oauth's options to choose what the providers answer."""

    def use(**options):
        clients = fake_oauth(**options)
        app.dependency_overrides[get_oauth_clients] = lambda: clients

    use()
    return use


def finish(client, provider):
    return client.post(
        f"/api/auth/oauth/{provider}", json={"code": "one-time-code", "verifier": VERIFIER}
    )


@pytest.mark.parametrize(
    ("provider", "address", "scope"),
    [
        ("github", "https://github.com/login/oauth/authorize", "user:email"),
        ("google", "https://accounts.google.com/o/oauth2/v2/auth", "openid email"),
    ],
)
def test_start_links_to_the_provider_with_a_hash_of_the_verifier(
    client, oauth, provider, address, scope
):
    body = client.get(f"/api/auth/oauth/{provider}").json()

    assert body["url"].split("?")[0] == address
    query = {key: values[0] for key, values in parse_qs(urlparse(body["url"]).query).items()}
    assert query["response_type"] == "code"
    assert query["state"] == body["state"]
    assert query["scope"] == scope
    assert query["redirect_uri"] == f"http://localhost:5173/sign-in/{provider}"
    digest = hashlib.sha256(body["verifier"].encode()).digest()
    assert query["code_challenge"] == base64.urlsafe_b64encode(digest).decode().rstrip("=")
    assert body["verifier"] not in body["url"]
    assert "client-secret" not in body["url"]


@BOTH
def test_first_sign_in_creates_an_account_and_later_ones_reuse_it(client, oauth, db, provider):
    seen: list[httpx.Request] = []
    oauth(seen=seen)
    first = finish(client, provider)
    # The email changed at the provider; the id is what identifies the person.
    oauth(email="new@example.com")
    second = finish(client, provider)

    assert first.status_code == 200
    assert first.json()["user"]["email"] == "ada@example.com"
    assert second.json()["user"]["id"] == first.json()["user"]["id"]
    user = db.query(User).one()
    assert getattr(user, f"{provider}_id") == IDS[provider]
    assert user.password_hash is None
    headers = {"Authorization": f"Bearer {second.json()['token']}"}
    assert client.get("/api/auth/me", headers=headers).status_code == 200
    sent = parse_qs(seen[0].content.decode())
    assert sent["grant_type"] == ["authorization_code"]
    assert sent["code"] == ["one-time-code"]
    assert sent["code_verifier"] == [VERIFIER]


def test_github_and_google_with_the_same_email_share_one_account(client, oauth, db):
    github = finish(client, "github")
    google = finish(client, "google")

    assert google.json()["user"]["id"] == github.json()["user"]["id"]
    user = db.query(User).one()
    assert (user.github_id, user.google_id) == (IDS["github"], IDS["google"])


@BOTH
def test_does_not_take_over_a_password_account_with_the_same_email(client, oauth, db, provider):
    register(client, "ada@example.com")

    response = finish(client, provider)

    assert response.status_code == 409
    user = db.query(User).one()
    assert (user.github_id, user.google_id) == (None, None)


def test_does_not_replace_another_account_at_the_same_provider(client, oauth, db):
    db.add(User(email="ada@example.com", google_id="someone-else"))
    db.commit()

    assert finish(client, "google").status_code == 409


def test_an_account_without_a_password_cannot_be_opened_with_one(client, oauth):
    finish(client, "github")

    response = client.post(
        "/api/auth/login", json={"email": "ada@example.com", "password": "anything at all"}
    )

    assert response.status_code == 401


@BOTH
@pytest.mark.parametrize(
    ("options", "status", "message"),
    [
        ({"token": {"error": "bad_verification_code"}}, 400, "expired"),  # GitHub's way
        ({"token": {"error": "invalid_grant"}, "status": 400}, 400, "expired"),  # Google's way
        ({"verified": False}, 400, "no verified email"),
        ({"status": 500}, 502, "didn't respond"),
    ],
)
def test_failures_explain_themselves_and_create_nothing(
    client, oauth, db, provider, options, status, message
):
    oauth(**options)

    response = finish(client, provider)

    assert response.status_code == status
    assert message in response.json()["detail"]
    assert db.query(User).count() == 0


def test_attempts_are_rate_limited(client, oauth):
    assert [finish(client, "google").status_code for _ in range(11)] == [200] * 10 + [429]


def test_unknown_or_unconfigured_providers_are_refused(client):
    assert client.get("/api/auth/oauth/github").status_code == 404
    assert finish(client, "google").status_code == 404
    assert client.get("/api/auth/oauth/facebook").status_code == 422


def test_a_provider_needs_both_id_and_secret_and_returns_to_the_first_origin(monkeypatch):
    monkeypatch.setattr(providers.settings, "github_client_id", "client-id")
    monkeypatch.setattr(providers.settings, "google_client_id", "client-id")
    assert get_oauth_clients() == {}

    monkeypatch.setattr(providers.settings, "google_client_secret", "client-secret")
    monkeypatch.setattr(
        providers.settings, "frontend_origins", "https://gitlas.example/,http://localhost:5173"
    )
    clients = get_oauth_clients()
    assert list(clients) == ["google"]
    query = parse_qs(urlparse(clients["google"].start().url).query)
    assert query["redirect_uri"] == ["https://gitlas.example/sign-in/google"]
