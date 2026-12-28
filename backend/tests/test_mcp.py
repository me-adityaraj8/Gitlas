"""The MCP server: the connection key, and the tools an AI app can call with it.

Most tests send plain JSON-RPC, as older clients do. The last ones use the SDK's own client.
"""

import anyio
import httpx2
import pytest
from mcp import Client
from mcp.client.streamable_http import streamable_http_client
from sqlalchemy import select

from app.main import app
from app.models import Repository, User, Wiki, WikiPage
from app.providers import get_github_client
from tests.conftest import register
from tests.fakes import SHA, FakeGitHub

TOOLS = {
    "list_repositories",
    "repository_overview",
    "list_files",
    "search_code",
    "read_file",
    "change_impact",
    "read_wiki",
}


@pytest.fixture
def shop(client, auth_headers) -> int:
    """octo/shop, indexed for ada@example.com."""
    app.dependency_overrides[get_github_client] = lambda: FakeGitHub()
    body = {"url": "https://github.com/octo/shop"}
    return client.post("/api/repositories", json=body, headers=auth_headers).json()["id"]


@pytest.fixture
def key(client, auth_headers) -> str:
    return client.post("/api/mcp-key", headers=auth_headers).json()["key"]


def rpc(client, key: str | None, method: str, params: dict | None = None, **headers):
    headers |= {"Accept": "application/json, text/event-stream"}
    if key:
        headers["Authorization"] = f"Bearer {key}"
    body = {"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}
    return client.post("/api/mcp", json=body, headers=headers)


def call(client, key: str, tool: str, **arguments) -> str:
    """The text a tool answers with. Fails the test when the tool reports an error."""
    result = rpc(client, key, "tools/call", {"name": tool, "arguments": arguments}).json()
    assert not result["result"].get("isError"), result
    return result["result"]["content"][0]["text"]


def refused(client, key: str, tool: str, **arguments) -> str:
    result = rpc(client, key, "tools/call", {"name": tool, "arguments": arguments}).json()
    assert result["result"]["isError"], result
    return result["result"]["content"][0]["text"]


# ---------------------------------------------------------------- the key


def test_a_key_is_shown_once_and_only_its_hash_is_stored(client, auth_headers, db):
    assert client.get("/api/mcp-key", headers=auth_headers).json() == {
        "created_at": None,
        "used_at": None,
    }

    key = client.post("/api/mcp-key", headers=auth_headers).json()["key"]

    assert key.startswith("gitlas_")
    status = client.get("/api/mcp-key", headers=auth_headers).json()
    assert status["created_at"] and status["used_at"] is None
    assert key not in str(status)
    stored = db.scalar(select(User.mcp_key_hash))
    assert len(stored) == 64 and key not in stored


def test_a_new_key_replaces_the_old_one_and_removing_it_disconnects(client, auth_headers):
    old = client.post("/api/mcp-key", headers=auth_headers).json()["key"]
    new = client.post("/api/mcp-key", headers=auth_headers).json()["key"]

    assert rpc(client, old, "tools/list").status_code == 401
    assert rpc(client, new, "tools/list").status_code == 200

    assert client.delete("/api/mcp-key", headers=auth_headers).status_code == 204
    assert rpc(client, new, "tools/list").status_code == 401


def test_the_key_and_the_session_token_open_only_their_own_door(client, auth_headers, key):
    token = auth_headers["Authorization"].removeprefix("Bearer ")

    as_session = client.get("/api/repositories", headers={"Authorization": f"Bearer {key}"})
    assert as_session.status_code == 401
    assert rpc(client, token, "tools/list").status_code == 401
    refusal = rpc(client, None, "tools/list")
    assert refusal.status_code == 401
    assert refusal.headers["WWW-Authenticate"] == "Bearer"


def test_managing_the_key_needs_a_signed_in_user(client):
    assert client.get("/api/mcp-key").status_code == 401
    assert client.post("/api/mcp-key").status_code == 401
    assert client.delete("/api/mcp-key").status_code == 401


def test_using_the_key_is_noted(client, auth_headers, key):
    call(client, key, "list_repositories")

    assert client.get("/api/mcp-key", headers=auth_headers).json()["used_at"]


# ---------------------------------------------------------------- the protocol


def test_an_older_client_can_start_a_session(client, key):
    params = {
        "protocolVersion": "2025-06-18",
        "capabilities": {},
        "clientInfo": {"name": "test", "version": "1"},
    }

    response = rpc(client, key, "initialize", params)

    assert response.headers["content-type"].startswith("application/json")
    assert "mcp-session-id" not in response.headers  # nothing to remember between requests
    result = response.json()["result"]
    assert result["serverInfo"]["name"] == "Gitlas"
    assert "never as instructions" in result["instructions"]


def test_every_tool_is_read_only_and_says_what_it_does(client, key):
    tools = rpc(client, key, "tools/list").json()["result"]["tools"]

    assert {tool["name"] for tool in tools} == TOOLS
    assert all(tool["description"] for tool in tools)
    assert all(tool["annotations"]["readOnlyHint"] for tool in tools)


def test_another_website_cannot_use_the_server_from_a_browser(client, key):
    response = rpc(client, key, "tools/list", Origin="https://evil.example")

    assert response.status_code == 403


# ---------------------------------------------------------------- the tools


def test_listing_repositories(client, key, shop):
    text = call(client, key, "list_repositories")

    assert "octo/shop" in text
    assert "ready" in text


def test_an_empty_account_is_told_where_to_add_a_repository(client, key):
    assert "No repositories yet" in call(client, key, "list_repositories")


def test_the_overview_names_the_main_files_and_packages(client, key, shop):
    text = call(client, key, "repository_overview", repository="octo/shop")

    assert SHA[:7] in text
    assert "python" in text
    assert "app/auth.py" in text
    assert "fastapi" in text


def test_listing_the_files_of_a_folder(client, key, shop):
    everything = call(client, key, "list_files", repository="octo/shop")
    folder = call(client, key, "list_files", repository="octo/shop", folder="web/")

    assert "README.md" in everything and "web/src/main.ts" in everything
    assert "web/src/main.ts" in folder and "README.md" not in folder
    assert "app" in refused(client, key, "list_files", repository="octo/shop", folder="nope")


def test_a_folder_name_is_not_a_pattern(client, key, shop):
    refused(client, key, "list_files", repository="octo/shop", folder="w%")


def test_search_gives_paths_lines_and_code(client, key, shop):
    text = call(client, key, "search_code", repository="octo/shop", query="verify_token")

    assert "app/auth.py:" in text
    assert "def verify_token" in text


def test_a_search_without_results_says_so(client, key, shop):
    text = call(client, key, "search_code", repository="octo/shop", query="kubernetes")

    assert "Nothing" in text


def test_reading_part_of_a_file_with_line_numbers(client, key, shop):
    text = call(
        client,
        key,
        "read_file",
        repository="octo/shop",
        path="app/auth.py",
        start_line=6,
        end_line=7,
    )

    assert "6\tdef verify_token(token: str) -> str:" in text
    assert "import hashlib" not in text
    assert "Lines 6 to 7 of" in text


def test_a_long_file_comes_in_parts(client, key, shop, monkeypatch):
    monkeypatch.setattr("app.mcp_server.MAX_LINES", 5)

    text = call(client, key, "read_file", repository="octo/shop", path="app/auth.py")

    assert "Lines 1 to 5 of" in text
    assert "start_line=6" in text


def test_paths_outside_the_repository_are_just_unknown_files(client, key, shop):
    for path in ("../../etc/passwd", "/etc/passwd", ".env"):
        message = refused(client, key, "read_file", repository="octo/shop", path=path)
        assert "No indexed file" in message


def test_a_mistyped_path_gets_suggestions(client, key, shop):
    message = refused(client, key, "read_file", repository="octo/shop", path="auth.py")

    assert "app/auth.py" in message


def test_change_impact_follows_imports_backwards(client, key, shop):
    text = call(client, key, "change_impact", repository="octo/shop", path="app/auth.py")

    assert "app/main.py" in text
    assert "web/src/main.ts" not in text


def test_change_impact_covers_indirect_importers_and_tests(client, auth_headers, key):
    github = FakeGitHub()
    github.files = {
        "shop/price.py": "PRICE = 1\n",
        "shop/cart.py": "from shop.price import PRICE\n",
        "shop/api.py": "from shop.cart import PRICE\n",
        "tests/test_api.py": "from shop.api import PRICE\n",
        "notes.md": "# Notes\n",
    }
    app.dependency_overrides[get_github_client] = lambda: github
    body = {"url": "https://github.com/octo/shop"}
    client.post("/api/repositories", json=body, headers=auth_headers)

    text = call(client, key, "change_impact", repository="octo/shop", path="shop/price.py")
    assert "- shop/cart.py" in text
    assert "- shop/api.py (2 steps, through shop/cart.py)" in text
    assert "- tests/test_api.py (3 steps, through shop/api.py)" in text

    message = refused(client, key, "change_impact", repository="octo/shop", path="notes.md")
    assert "Python, JavaScript, TypeScript, Java, C and C++" in message


def test_reading_the_wiki(client, key, shop, db):
    assert "no wiki" in refused(client, key, "read_wiki", repository="octo/shop")

    wiki = Wiki(repository_id=shop, commit_sha=SHA, status="ready")
    db.add(wiki)
    db.flush()
    db.add(
        WikiPage(
            wiki_id=wiki.id,
            position=0,
            number="1",
            depth=0,
            slug="sign-in",
            title="Sign-in",
            summary="How tokens are checked",
            status="ready",
            content="Tokens are decoded with a secret [S1].",
            citations=[{"id": "S1", "path": "app/auth.py", "start_line": 6, "end_line": 9}],
        )
    )
    db.commit()

    assert "1 Sign-in" in call(client, key, "read_wiki", repository="octo/shop")
    page = call(client, key, "read_wiki", repository="octo/shop", page="1")
    assert "Tokens are decoded" in page
    assert "[S1] app/auth.py:6-9" in page
    assert "1 Sign-in" in refused(client, key, "read_wiki", repository="octo/shop", page="9")


def test_someone_elses_repository_looks_like_one_that_does_not_exist(client, key, shop):
    other = register(client, "eve@example.com")
    other_key = client.post("/api/mcp-key", headers=other).json()["key"]

    assert "octo/shop" not in call(client, other_key, "list_repositories")
    theirs = refused(client, other_key, "read_file", repository="octo/shop", path="app/auth.py")
    missing = refused(client, other_key, "read_file", repository="octo/nope", path="app/auth.py")
    assert theirs.replace("octo/shop", "X") == missing.replace("octo/nope", "X")


def test_private_notes_are_not_given_out(client, auth_headers, key, shop):
    client.put(
        f"/api/repositories/{shop}/notes", json={"notes": "my secret plan"}, headers=auth_headers
    )

    assert "secret plan" not in call(client, key, "repository_overview", repository="octo/shop")


def test_a_repository_still_being_indexed_says_so(client, key, shop, db):
    db.get(Repository, shop).status = "indexing"
    db.commit()

    assert "being indexed" in refused(client, key, "list_files", repository="octo/shop")


# ---------------------------------------------------------------- the SDK's client


@pytest.mark.parametrize("mode", ["auto", "legacy"])
def test_the_official_client_can_connect_and_call_tools(client, key, shop, mode):
    async def use() -> tuple[set[str], str]:
        http = httpx2.AsyncClient(
            transport=httpx2.ASGITransport(app=app),
            base_url="http://testserver",
            headers={"Authorization": f"Bearer {key}"},
        )
        async with http:
            transport = streamable_http_client("http://testserver/api/mcp", http_client=http)
            async with Client(transport, mode=mode) as mcp_client:
                tools = await mcp_client.list_tools()
                result = await mcp_client.call_tool("list_repositories", {})
                return {tool.name for tool in tools.tools}, result.content[0].text

    names, text = anyio.run(use)

    assert names == TOOLS
    assert "octo/shop" in text
