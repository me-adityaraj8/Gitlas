import pytest

from app.main import app
from app.providers import get_embedder, get_github_client
from app.search import Hit, code_names, file_names, query_terms, reciprocal_rank_fusion
from tests.conftest import register
from tests.fakes import FakeEmbedder, FakeGitHub


@pytest.fixture
def indexed(client, auth_headers):
    """octo/shop indexed with fake embeddings; returns the repository id."""
    embedder = FakeEmbedder()
    app.dependency_overrides[get_github_client] = lambda: FakeGitHub()
    app.dependency_overrides[get_embedder] = lambda: embedder
    response = client.post("/api/repositories", json={"url": "octo/shop"}, headers=auth_headers)
    return response.json()["id"]


def search(client, headers, repo_id, q, mode="hybrid"):
    return client.get(
        f"/api/repositories/{repo_id}/search", params={"q": q, "mode": mode}, headers=headers
    )


def test_keyword_search_finds_symbols_and_match_lines(client, auth_headers, indexed):
    body = search(client, auth_headers, indexed, "verify_token", mode="keyword").json()

    assert body["mode"] == "keyword"
    top = body["results"][0]
    assert top["path"] == "app/auth.py"
    assert top["symbol"] == "verify_token"
    assert 6 in top["match_lines"]  # the line that defines it
    assert "def verify_token" in top["snippet"]


@pytest.mark.parametrize("name", ["app/db.py", "db.py"])
def test_a_file_named_in_the_question_comes_first(client, auth_headers, indexed, name):
    # The other words match app/auth.py much better.
    question = f"How does {name} verify_token decode the token?"

    body = search(client, auth_headers, indexed, question, mode="keyword").json()

    assert body["results"][0]["path"] == "app/db.py"
    assert "app/auth.py" in [result["path"] for result in body["results"]]


def test_file_names_are_read_from_a_question():
    assert file_names("What happens when pi-extension/index.js runs?") == ["pi-extension/index.js"]
    assert file_names("Compare db.py and auth.py.") == ["db.py", "auth.py"]
    assert file_names("How does routing work?") == []


def test_a_function_named_in_the_question_comes_first(client, auth_headers, indexed):
    # "orders", "user" and "session" match the other files much better.
    question = "Which orders does hash_password return to the user session?"

    body = search(client, auth_headers, indexed, question, mode="keyword").json()

    assert body["results"][0]["path"] == "app/auth.py"
    assert "app/db.py" in [result["path"] for result in body["results"]]


def test_code_names_are_read_from_a_question():
    assert code_names("In what order does full_dispatch_request run?") == ["full_dispatch_request"]
    assert code_names("Who calls renderOrders?") == ["renderOrders"]
    assert code_names("How does routing work?") == []


def test_keyword_search_treats_underscores_literally(client, auth_headers, indexed):
    # In SQL LIKE, "_" matches any character; we escape it so "a_b" doesn't match "axb".
    body = search(client, auth_headers, indexed, "get_session", mode="keyword").json()

    assert {result["path"] for result in body["results"]} == {"app/db.py", "app/main.py"}


def test_semantic_search_ranks_by_meaning(client, auth_headers, indexed):
    body = search(client, auth_headers, indexed, "decode the jwt token", mode="semantic").json()

    assert body["mode"] == "semantic"
    assert body["results"][0]["path"] == "app/auth.py"


def test_hybrid_search_merges_both_rankings(client, auth_headers, indexed):
    body = search(client, auth_headers, indexed, "orders for user").json()

    assert body["mode"] == "hybrid"
    paths = [result["path"] for result in body["results"]]
    assert "app/db.py" in paths[:3]


def test_semantic_search_falls_back_to_keyword_without_embeddings(client, auth_headers):
    app.dependency_overrides[get_github_client] = lambda: FakeGitHub()
    app.dependency_overrides[get_embedder] = lambda: None
    repo_id = client.post(
        "/api/repositories", json={"url": "octo/shop"}, headers=auth_headers
    ).json()["id"]

    body = search(client, auth_headers, repo_id, "verify_token", mode="semantic").json()

    assert body["mode"] == "keyword"
    assert "keyword results" in body["notice"]
    assert body["results"][0]["path"] == "app/auth.py"


def test_file_matches_prefer_file_names(client, auth_headers, indexed):
    body = search(client, auth_headers, indexed, "orders", mode="keyword").json()

    assert body["files"][0]["path"] == "web/src/orders.ts"


def test_search_validates_input_and_ownership(client, auth_headers, indexed):
    other = register(client, "grace@example.com")

    assert search(client, auth_headers, indexed, "").status_code == 422
    assert search(client, auth_headers, indexed, "x", mode="fuzzy").status_code == 422
    assert search(client, other, indexed, "verify_token").status_code == 404


def test_query_terms_and_rrf():
    assert query_terms("How does verify_token work? verify_token!") == ["verify_token", "work"]
    assert query_terms("How are tokens verified?") == ["token", "verif"]
    assert query_terms("how does it") == ["how", "does", "it"]  # nothing but common words

    def hit(chunk_id):
        return Hit(chunk_id, "p", "python", None, "code", 1, 2, "", 0.0)

    fused = reciprocal_rank_fusion([[hit(1), hit(2), hit(3)], [hit(3), hit(1)]])

    # 1 is ranked 1st and 2nd; 3 is 3rd and 1st; 2 appears once.
    assert [h.chunk_id for h in fused] == [1, 3, 2]


def test_plural_and_singular_words_find_each_other():
    from app.search import query_terms

    assert query_terms("tell me about all the dependencies in this project") == ["dependenc"]
    assert query_terms("which dependency") == ["dependenc"]


def test_questions_about_tests_find_the_tests(client, auth_headers):
    code = "def parse_price(text):\n    # parse_price('2') gives 2.0\n    return float(text)\n"
    files = {
        "shop/price.py": code,
        "tests/test_price.py": "from shop.price import parse_price\n\n\n"
        "def test_parse_price():\n    assert parse_price('2') == 2\n",
    }
    app.dependency_overrides[get_github_client] = lambda: FakeGitHub(files)
    repo = client.post("/api/repositories", json={"url": "octo/shop"}, headers=auth_headers).json()

    def first(question: str) -> str:
        response = search(client, auth_headers, repo["id"], question, mode="keyword")
        return response.json()["results"][0]["path"]

    assert first("how does parse_price work") == "shop/price.py"
    assert first("where is parse_price tested") == "tests/test_price.py"


def test_the_candidate_limit_keeps_the_best_matches(client, auth_headers, monkeypatch):
    monkeypatch.setattr("app.search.CANDIDATES", 3)
    files = {f"a{n}.py": f"def order_{n}():\n    return {n}\n" for n in range(6)}
    files["z.py"] = "def refund():\n    return 'order refund'\n"  # last in the index
    app.dependency_overrides[get_github_client] = lambda: FakeGitHub(files)
    repo = client.post("/api/repositories", json={"url": "octo/shop"}, headers=auth_headers).json()

    body = search(client, auth_headers, repo["id"], "order refund", mode="keyword").json()

    assert body["results"][0]["path"] == "z.py"


def test_a_changelog_ranks_below_the_code_it_mentions(client, auth_headers):
    files = {
        "CHANGELOG.md": "# Changelog\n\n- refund: faster refund\n- refund: fix refund twice\n",
        "pay.py": "def refund(order):\n    return order.total\n",
    }
    app.dependency_overrides[get_github_client] = lambda: FakeGitHub(files)
    repo = client.post("/api/repositories", json={"url": "octo/shop"}, headers=auth_headers).json()

    def first(question: str) -> str:
        response = search(client, auth_headers, repo["id"], question, mode="keyword")
        return response.json()["results"][0]["path"]

    assert first("how does refund work") == "pay.py"
    assert first("refund changelog") == "CHANGELOG.md"
