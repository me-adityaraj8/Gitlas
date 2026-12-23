import subprocess
import sys
from datetime import UTC, datetime, timedelta

from sqlalchemy import update

from app.config import settings
from app.models import AuthSession, User
from tests.conftest import register


def test_register_returns_a_token_that_identifies_the_user(client):
    response = client.post(
        "/api/auth/register", json={"email": " Ada@Example.com ", "password": "long enough pw"}
    )

    assert response.status_code == 201
    body = response.json()
    assert body["user"]["email"] == "ada@example.com"  # normalized
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {body['token']}"})
    assert me.status_code == 200
    assert me.json()["email"] == "ada@example.com"


def test_password_is_stored_hashed(client, db):
    register(client, "ada@example.com", "correct horse battery")

    user = db.query(User).one()
    assert user.password_hash != "correct horse battery"
    assert user.password_hash.startswith("$argon2")


def test_register_rejects_duplicate_email(client):
    register(client, "ada@example.com")

    response = client.post(
        "/api/auth/register", json={"email": "ADA@example.com", "password": "another password"}
    )

    assert response.status_code == 409
    assert "already exists" in response.json()["detail"]


def test_register_validates_email_and_password(client):
    bad_email = client.post("/api/auth/register", json={"email": "nope", "password": "long enough"})
    short_pw = client.post("/api/auth/register", json={"email": "a@b.co", "password": "short"})

    assert bad_email.status_code == 422
    assert short_pw.status_code == 422


def test_login_with_correct_and_incorrect_passwords(client):
    register(client, "ada@example.com", "correct horse battery")

    wrong = client.post(
        "/api/auth/login", json={"email": "ada@example.com", "password": "wrong password"}
    )
    unknown = client.post(
        "/api/auth/login", json={"email": "who@example.com", "password": "wrong password"}
    )
    right = client.post(
        "/api/auth/login", json={"email": "ada@example.com", "password": "correct horse battery"}
    )

    assert wrong.status_code == 401
    # Same message either way, so the response doesn't reveal which emails exist.
    assert unknown.status_code == 401
    assert wrong.json()["detail"] == unknown.json()["detail"]
    assert right.status_code == 200
    assert right.json()["token"]


def test_protected_routes_need_a_valid_token(client):
    assert client.get("/api/auth/me").status_code == 401
    bad = client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-real-token"})
    assert bad.status_code == 401


def test_logout_revokes_the_token(client, auth_headers):
    assert client.post("/api/auth/logout", headers=auth_headers).status_code == 204
    assert client.get("/api/auth/me", headers=auth_headers).status_code == 401


def test_expired_sessions_are_rejected(client, auth_headers, db):
    db.execute(update(AuthSession).values(expires_at=datetime.now(UTC) - timedelta(minutes=1)))
    db.commit()

    response = client.get("/api/auth/me", headers=auth_headers)

    assert response.status_code == 401
    assert "expired" in response.json()["detail"]


def test_sign_in_attempts_are_rate_limited(client):
    statuses = [
        client.post(
            "/api/auth/login", json={"email": "a@example.com", "password": "guess"}
        ).status_code
        for _ in range(11)
    ]

    assert statuses[:10] == [401] * 10
    assert statuses[10] == 429


def test_a_faked_address_does_not_dodge_the_sign_in_limit(client):
    guess = {"email": "a@example.com", "password": "guess"}
    statuses = [
        client.post(
            "/api/auth/login",
            json=guess,
            headers={"X-Forwarded-For": f"9.9.9.{n}", "X-Real-IP": f"9.9.9.{n}"},
        ).status_code
        for n in range(11)
    ]

    assert statuses[10] == 429


def test_visitors_behind_the_hosts_proxy_are_limited_separately(client, monkeypatch):
    monkeypatch.setattr(settings, "client_ip_header", "X-Real-IP")
    guess = {"email": "a@example.com", "password": "guess"}
    for _ in range(11):
        blocked = client.post("/api/auth/login", json=guess, headers={"X-Real-IP": "1.1.1.1"})
    other = client.post("/api/auth/login", json=guess, headers={"X-Real-IP": "2.2.2.2"})

    assert blocked.status_code == 429
    assert other.status_code == 401


def test_the_claude_sdk_is_not_loaded_at_startup():
    # Loading it is a third of the start time, and most setups never use Claude.
    check = "import sys, app.main; sys.exit('anthropic' in sys.modules)"
    assert subprocess.run([sys.executable, "-c", check]).returncode == 0
