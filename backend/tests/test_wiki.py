"""Wikis: planning, writing pages, the routes, and public reading. No real model calls."""

import json
import re
import threading
from dataclasses import replace
from datetime import UTC, datetime, timedelta

import pytest

from app.config import settings
from app.llm import LLMError, LLMResult
from app.main import app
from app.models import Wiki, WikiPage
from app.providers import get_embedder, get_github_client, get_llm
from app.routes import wiki as wiki_routes
from app.wiki import MAX_PAGES, read_outline, recover_interrupted_wikis
from tests.conftest import register
from tests.fakes import FakeEmbedder, FakeGitHub

OUTLINE = {
    "pages": [
        {
            "title": "Overview",
            "summary": "What the shop does and how it starts.",
            "files": ["README.md", "./app/main.py", "invented/file.py"],
            "children": [
                {
                    "title": "Authentication",
                    "summary": "How tokens are checked.",
                    "files": ["app/auth.py"],
                }
            ],
        },
        {
            "title": "Web client",
            "summary": "The TypeScript front end.",
            "files": ["web/src/main.ts", "web/src/orders.ts"],
        },
    ]
}

PAGE = (
    "# {title}\n\n"
    "This part handles requests [S1].\n\n"
    "## How it flows [S2]\n\n"
    "It reads from the database [S2][S99].\n\n"
    "```mermaid\nflowchart LR\n  A --> B\n```"
)


class FakeWikiLLM:
    """Returns an outline for the planning call and a short page for every other call."""

    context_chars = 40_000
    max_parallel = 2

    def __init__(self, outline: str | None = None, fail_titles: tuple[str, ...] = ()) -> None:
        self.outline = json.dumps(OUTLINE) if outline is None else outline
        self.fail_titles = fail_titles
        self.calls: list[dict] = []
        self._lock = threading.Lock()  # pages are written from several threads

    def complete(self, system: str, messages: list[dict], max_tokens: int = 16_000):
        prompt = messages[-1]["content"]
        with self._lock:
            self.calls.append({"system": system, "prompt": prompt})
        if "Plan a wiki" in prompt:
            text = self.outline
        else:
            title = re.search(r'Write the wiki page "[\d.]+ ([^"]+)"', prompt).group(1)
            if title in self.fail_titles:
                raise LLMError("Gemini's rate limit was reached.")
            text = PAGE.format(title=title)
        return LLMResult(text, "fake-model", input_tokens=1000, output_tokens=200, latency_ms=5)


class ForgetfulLLM(FakeWikiLLM):
    """Cites nothing the first time it writes a page. The second time works, or fails if told to."""

    def __init__(self, fails_later: bool = False) -> None:
        super().__init__()
        self.fails_later = fails_later

    def complete(self, system: str, messages: list[dict], max_tokens: int = 16_000):
        result = super().complete(system, messages, max_tokens)
        if len(self.calls) <= 4:  # the outline, and the first try of all three pages
            return replace(result, text=re.sub(r"\[S\d+\]", "", result.text))
        if self.fails_later:
            raise LLMError("Groq's rate limit was reached.")
        return result


@pytest.fixture
def add_repo(client, auth_headers):
    """Add octo/shop, indexed by the time this returns (TestClient runs background tasks)."""

    def add(llm=None) -> int:
        app.dependency_overrides[get_github_client] = lambda: FakeGitHub()
        app.dependency_overrides[get_embedder] = lambda: FakeEmbedder()
        app.dependency_overrides[get_llm] = lambda: llm
        response = client.post("/api/repositories", json={"url": "octo/shop"}, headers=auth_headers)
        assert response.status_code == 202, response.text
        return response.json()["id"]

    return add


def test_the_wiki_is_written_after_indexing(client, auth_headers, add_repo):
    llm = FakeWikiLLM()
    repo_id = add_repo(llm)

    wiki = client.get(f"/api/repositories/{repo_id}/wiki", headers=auth_headers).json()

    assert wiki["status"] == "ready"
    assert wiki["outdated"] is False
    assert wiki["repository"]["full_name"] == "octo/shop"
    pages = wiki["pages"]
    assert [(p["number"], p["depth"], p["title"]) for p in pages] == [
        ("1", 0, "Overview"),
        ("1.1", 1, "Authentication"),
        ("2", 0, "Web client"),
    ]
    assert [p["slug"] for p in pages] == ["overview", "authentication", "web-client"]
    # Files the model made up are dropped; "./app/main.py" is matched to app/main.py.
    assert pages[0]["files"] == ["README.md", "app/main.py"]
    page = pages[1]
    assert page["status"] == "ready"
    assert not page["content"].startswith("#")  # the title is shown by the app instead
    assert "## How it flows\n" in page["content"]  # no citations in headings
    assert "[S99]" not in page["content"]  # only sources that were given survive
    assert [c["id"] for c in page["citations"]] == ["S1", "S2"]
    assert "```mermaid" in page["content"]
    assert wiki["model"] == "fake-model"
    assert (wiki["input_tokens"], wiki["output_tokens"]) == (4000, 800)  # plan + 3 pages


def test_prompts_carry_the_files_sources_and_injection_warning(add_repo):
    llm = FakeWikiLLM()
    add_repo(llm)

    plan, *pages = llm.calls
    assert "<file_list>" in plan["prompt"]
    assert "app/main.py" in plan["prompt"]
    assert "<readme>" in plan["prompt"]
    auth_page = next(call for call in pages if '"1.1 Authentication"' in call["prompt"])
    assert "<wiki_outline>" in auth_page["prompt"]
    assert 'path="app/auth.py"' in auth_page["prompt"]  # its key file is a source
    assert "untrusted" in auth_page["system"]


def test_writing_a_wiki_on_request(client, auth_headers, add_repo):
    repo_id = add_repo(None)  # no model key while indexing, so no automatic wiki
    url = f"/api/repositories/{repo_id}/wiki"
    assert client.get(url, headers=auth_headers).status_code == 404
    assert client.post(url, headers=auth_headers).status_code == 503  # still no key

    app.dependency_overrides[get_llm] = lambda: FakeWikiLLM()
    started = client.post(url, headers=auth_headers)
    again = client.post(url, headers=auth_headers)

    assert started.status_code == 202
    assert started.json()["status"] == "queued"
    assert client.get(url, headers=auth_headers).json()["status"] == "ready"
    assert again.status_code == 409  # it already describes the indexed commit


def test_an_unreadable_outline_falls_back_to_the_folders(client, auth_headers, add_repo):
    repo_id = add_repo(FakeWikiLLM(outline="Sorry, here are some thoughts instead."))

    wiki = client.get(f"/api/repositories/{repo_id}/wiki", headers=auth_headers).json()

    titles = [page["title"] for page in wiki["pages"]]
    assert titles[0] == "Overview"
    assert "app" in titles
    assert wiki["status"] == "ready"


def test_only_the_missing_pages_are_written_again(client, auth_headers, add_repo):
    repo_id = add_repo(FakeWikiLLM(fail_titles=("Web client",)))
    wiki_url = f"/api/repositories/{repo_id}/wiki"

    first = client.get(wiki_url, headers=auth_headers).json()

    assert first["status"] == "ready"
    assert [page["status"] for page in first["pages"]] == ["ready", "ready", "failed"]
    assert "rate limit" in first["error"]  # says why a page is missing

    # Free tiers allow few requests a day, so the second try plans nothing and keeps
    # the pages that are already written.
    llm = FakeWikiLLM()
    app.dependency_overrides[get_llm] = lambda: llm
    again = client.post(wiki_url, headers=auth_headers)
    second = client.get(wiki_url, headers=auth_headers).json()

    assert again.status_code == 202
    assert [page["status"] for page in second["pages"]] == ["ready", "ready", "ready"]
    assert second["pages"][:2] == first["pages"][:2]
    assert second["error"] is None
    assert len(llm.calls) == 1
    assert 'Write the wiki page "2 Web client"' in llm.calls[0]["prompt"]
    assert second["input_tokens"] == first["input_tokens"] + 1000


def test_a_page_that_cites_nothing_is_written_once_more(client, auth_headers, add_repo):
    repo_id = add_repo(ForgetfulLLM())

    wiki = client.get(f"/api/repositories/{repo_id}/wiki", headers=auth_headers).json()

    assert [bool(page["citations"]) for page in wiki["pages"]] == [True, True, True]


def test_a_page_keeps_its_first_version_when_the_second_try_fails(client, auth_headers, add_repo):
    repo_id = add_repo(ForgetfulLLM(fails_later=True))

    wiki = client.get(f"/api/repositories/{repo_id}/wiki", headers=auth_headers).json()

    assert (wiki["status"], wiki["error"]) == ("ready", None)
    assert all("handles requests" in page["content"] for page in wiki["pages"])


def test_the_wiki_fails_when_no_page_can_be_written(client, auth_headers, add_repo):
    repo_id = add_repo(FakeWikiLLM(fail_titles=("Overview", "Authentication", "Web client")))

    wiki = client.get(f"/api/repositories/{repo_id}/wiki", headers=auth_headers).json()

    assert wiki["status"] == "failed"
    assert "rate limit" in wiki["error"]


def share(client, repo_id, headers, shared=True):
    url = f"/api/repositories/{repo_id}/wiki/sharing"
    return client.put(url, json={"shared": shared}, headers=headers)


def test_a_wiki_is_private_until_its_owner_shares_it(client, auth_headers, add_repo, monkeypatch):
    monkeypatch.setattr(wiki_routes, "EXAMPLES", ("octo/shop",))
    repo_id = add_repo(FakeWikiLLM())
    stranger = register(client, "eve@example.com")

    private = client.get("/api/wikis/octo/shop")
    missing = client.get("/api/wikis/octo/elsewhere")
    assert private.status_code == missing.status_code == 404
    assert private.json()["detail"].replace("shop", "elsewhere") == missing.json()["detail"]
    assert client.get("/api/wikis").json() == []
    assert share(client, repo_id, stranger).status_code == 404
    assert client.get("/api/wikis/octo/shop").status_code == 404

    assert share(client, repo_id, auth_headers).json()["shared"] is True
    etag = client.get("/api/wikis/octo/shop").headers["etag"]
    assert share(client, repo_id, auth_headers, shared=False).json()["shared"] is False
    again = client.get("/api/wikis/octo/shop", headers={"If-None-Match": etag})
    assert again.status_code == 404  # a browser's old copy isn't confirmed either


def test_a_rewritten_wiki_stays_shared(client, auth_headers, add_repo, db):
    repo_id = add_repo(FakeWikiLLM(fail_titles=("Web client",)))
    share(client, repo_id, auth_headers)

    app.dependency_overrides[get_llm] = lambda: FakeWikiLLM()
    rewrite = client.post(f"/api/repositories/{repo_id}/wiki", headers=auth_headers)

    assert rewrite.status_code == 202
    assert client.get("/api/wikis/octo/shop").status_code == 200


def test_anyone_can_read_a_shared_wiki_and_browsers_can_reuse_it(client, auth_headers, add_repo):
    share(client, add_repo(FakeWikiLLM()), auth_headers)

    first = client.get("/api/wikis/OCTO/Shop")  # no sign-in; names match in any case
    etag = first.headers["etag"]
    second = client.get("/api/wikis/octo/shop", headers={"If-None-Match": etag})

    assert first.status_code == 200
    assert first.json()["repository"]["full_name"] == "octo/shop"
    assert "user_id" not in first.text and "notes" not in first.text
    assert first.headers["cache-control"] == "private, no-cache"
    assert first.headers["content-encoding"] == "gzip"  # compressed on the way out
    assert second.status_code == 304
    assert client.get("/api/wikis/octo/elsewhere").status_code == 404
    assert client.get("/api/wikis/octo/bad%20name").status_code == 422


def test_the_public_list_shows_only_chosen_examples(client, auth_headers, add_repo, monkeypatch):
    share(client, add_repo(FakeWikiLLM()), auth_headers)
    assert client.get("/api/wikis").json() == []

    monkeypatch.setattr(wiki_routes, "EXAMPLES", ("pallets/flask", "octo/shop"))

    listed = client.get("/api/wikis").json()

    assert [(item["full_name"], item["pages"]) for item in listed] == [("octo/shop", 3)]


def test_only_the_owner_can_write_or_see_the_wiki_in_the_app(client, add_repo):
    repo_id = add_repo(FakeWikiLLM())
    stranger = register(client, "eve@example.com")

    assert client.get(f"/api/repositories/{repo_id}/wiki", headers=stranger).status_code == 404
    assert client.post(f"/api/repositories/{repo_id}/wiki", headers=stranger).status_code == 404


def test_reindexing_waits_for_a_wiki_being_written(client, auth_headers, add_repo, db):
    repo_id = add_repo(FakeWikiLLM())
    wiki = db.query(Wiki).filter_by(repository_id=repo_id).one()
    wiki.status = "writing"
    db.commit()

    response = client.post(f"/api/repositories/{repo_id}/reindex", headers=auth_headers)

    assert response.status_code == 409
    assert "wiki" in response.json()["detail"]


def test_interrupted_wikis_are_marked_failed(add_repo, db):
    repo_id = add_repo(FakeWikiLLM())
    wiki = db.query(Wiki).filter_by(repository_id=repo_id).one()
    wiki.status = "writing"
    db.commit()

    assert recover_interrupted_wikis(db) == 1
    db.refresh(wiki)
    assert wiki.status == "failed"
    assert "restarted" in wiki.error


def test_an_interrupted_wiki_continues_where_it_stopped(client, auth_headers, add_repo, db):
    repo_id = add_repo(FakeWikiLLM())
    wiki = db.query(Wiki).filter_by(repository_id=repo_id).one()
    wiki.status = "failed"
    last_page = db.query(WikiPage).filter_by(wiki_id=wiki.id, title="Web client").one()
    last_page.status, last_page.content = "pending", ""
    db.commit()

    llm = FakeWikiLLM()
    app.dependency_overrides[get_llm] = lambda: llm
    client.post(f"/api/repositories/{repo_id}/wiki", headers=auth_headers)
    after = client.get(f"/api/repositories/{repo_id}/wiki", headers=auth_headers).json()

    assert after["status"] == "ready"
    assert all(page["status"] == "ready" for page in after["pages"])
    assert len(llm.calls) == 1


def test_outlines_are_capped_and_slugs_stay_unique():
    many = {"pages": [{"title": "Same title", "files": []} for _ in range(MAX_PAGES + 5)]}

    pages = read_outline(json.dumps(many), set())

    assert len(pages) == MAX_PAGES
    assert pages[1].slug == "same-title-2"
    with pytest.raises(ValueError):
        read_outline("not json at all", set())
    with pytest.raises(ValueError):
        read_outline('{"pages": []}', set())


def test_the_wiki_waits_out_a_short_limit_but_not_a_daily_one(monkeypatch):
    from app import wiki
    from tests.fakes import FakeLLM

    sleeps: list[float] = []
    monkeypatch.setattr(wiki.time, "sleep", sleeps.append)

    with pytest.raises(LLMError):
        wiki.complete_patiently(FakeLLM(error=LLMError("busy", retry_after=20)), "page", 100)
    assert sleeps == [20, 20, 20]

    with pytest.raises(LLMError):
        wiki.complete_patiently(FakeLLM(error=LLMError("daily", retry_after=1_800)), "page", 100)
    assert len(sleeps) == 3


def test_the_wiki_does_not_wait_past_its_deadline(monkeypatch):
    from app import wiki
    from tests.fakes import FakeLLM

    sleeps: list[float] = []
    monkeypatch.setattr(wiki.time, "sleep", sleeps.append)
    busy = FakeLLM(error=LLMError("busy", retry_after=20))

    with pytest.raises(LLMError):
        wiki.complete_patiently(busy, "page", 100, deadline=wiki.time.monotonic() + 5)
    assert sleeps == []


def test_a_wiki_cut_off_by_the_host_fails_by_its_age(
    client, auth_headers, add_repo, db, monkeypatch
):
    monkeypatch.setattr(settings, "job_seconds", 300)
    repo_id = add_repo(FakeWikiLLM())
    changed = datetime.now(UTC) - timedelta(seconds=400)
    db.query(Wiki).filter_by(repository_id=repo_id).update(
        {"status": "writing", "updated_at": changed}
    )
    db.commit()

    response = client.get(f"/api/repositories/{repo_id}/wiki", headers=auth_headers)
    assert response.json()["status"] == "failed"
