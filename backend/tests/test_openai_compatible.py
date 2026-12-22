"""The Groq/Gemini client and provider selection, run against canned HTTP responses."""

import json

import httpx
import pytest

from app import providers
from app.llm import ClaudeLLM, LLMError
from app.openai_compatible import OpenAICompatibleLLM


def reply(text: str = "Answer [S1]", finish_reason: str = "stop") -> dict:
    return {
        "model": "gemini-3.8-flash",
        "choices": [
            {"message": {"role": "assistant", "content": text}, "finish_reason": finish_reason}
        ],
        "usage": {"prompt_tokens": 900, "completion_tokens": 60},
    }


def make_llm(*responses: httpx.Response, seen: list | None = None):
    queue = list(responses)

    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        return queue.pop(0)

    return OpenAICompatibleLLM(
        label="Gemini",
        key_name="GEMINI_API_KEY",
        base_url="https://example.test/v1beta/openai/",
        api_key="test-key",
        model="gemini-3.8-flash",
        effort="low",
        context_chars=40_000,
        max_parallel=3,
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )


def test_sends_a_chat_completion_and_reads_the_answer():
    seen: list[httpx.Request] = []
    llm = make_llm(httpx.Response(200, json=reply()), seen=seen)

    result = llm.complete("system rules", [{"role": "user", "content": "question"}], max_tokens=900)

    assert result.text == "Answer [S1]"
    assert (result.input_tokens, result.output_tokens) == (900, 60)
    assert result.model == "gemini-3.8-flash"
    assert result.truncated is False
    request = seen[0]
    assert str(request.url) == "https://example.test/v1beta/openai/chat/completions"
    assert request.headers["authorization"] == "Bearer test-key"
    body = json.loads(request.content)
    assert body["messages"] == [
        {"role": "system", "content": "system rules"},
        {"role": "user", "content": "question"},
    ]
    assert body["max_tokens"] == 900
    assert body["reasoning_effort"] == "low"


@pytest.mark.parametrize(
    ("body", "message"),
    [
        # Shortened from a real reply of Gemini's free tier.
        ("Quota exceeded, limit: 20. Generate content requests per day limit exceeded", "daily"),
        ("Too many requests", "a few requests a minute"),
    ],
)
def test_rate_limit_errors_say_which_limit_was_reached(body, message):
    refusal = httpx.Response(429, text=body, headers={"retry-after": "3600"})

    with pytest.raises(LLMError, match=message):
        make_llm(refusal).complete("rules", [{"role": "user", "content": "question"}])


def test_replies_are_capped_at_the_providers_output_limit():
    seen: list[httpx.Request] = []
    llm = make_llm(httpx.Response(200, json=reply()), seen=seen)
    llm.max_output_tokens = 3_500

    llm.complete("s", [{"role": "user", "content": "q"}], max_tokens=16_000)

    assert json.loads(seen[0].content)["max_tokens"] == 3_500


def test_a_length_stop_marks_the_answer_truncated():
    llm = make_llm(httpx.Response(200, json=reply(finish_reason="length")))
    assert llm.complete("s", [{"role": "user", "content": "q"}]).truncated is True


@pytest.mark.parametrize(
    ("response", "seconds"),
    [
        (httpx.Response(429, headers={"retry-after": "7"}, text="slow down"), 7),  # Groq
        (httpx.Response(429, text='[{"error": {"details": [{"retryDelay": "37s"}]}}]'), 37),
        (httpx.Response(503, text="high demand"), 60),  # no hint
        (httpx.Response(429, headers={"retry-after": "5"}, text="requests per day"), 1_800),
        (httpx.Response(404, text="no such model"), 3_600),
        (httpx.Response(400, text="bad request"), 0),  # the question's fault, not the model's
    ],
)
def test_errors_say_how_long_to_leave_the_model_alone(response, seconds):
    with pytest.raises(LLMError) as error:
        make_llm(response).complete("s", [{"role": "user", "content": "q"}])
    assert error.value.retry_after == seconds


@pytest.mark.parametrize(
    ("status", "message"),
    [
        (401, "Check GEMINI_API_KEY"),
        (404, "Check LLM_MODEL"),
        (413, "bigger than"),
        (400, "couldn't process"),
        (500, "having problems"),
    ],
)
def test_errors_become_messages_users_can_act_on(status, message):
    llm = make_llm(httpx.Response(status, json={"error": "nope"}))
    with pytest.raises(LLMError, match=message):
        llm.complete("s", [{"role": "user", "content": "q"}])


@pytest.mark.parametrize(
    ("written", "expected"),
    [
        ("It reads the log【S3†L1-L5】.", "It reads the log[S3]."),
        ("Both【S1】 and 【S2†L1-L9, S4†L3】", "Both[S1] and [S2][S4]"),
        ("Set up [`S1`][`S4`], then [`S2`, `S3†L4`]", "Set up [S1][S4], then [S2][S3]"),
        (
            "Both are empty [**S1**][**S2**], see [**S3, S4**]",
            "Both are empty [S1][S2], see [S3][S4]",
        ),
        ("Run it [\u200bS3\u200b].", "Run it [S3]."),
        ("const s = [S3Client, S3]", "const s = [S3Client, S3]"),
        ("hooks/band\u2011import.js [S1]", "hooks/band-import.js [S1]"),
        ("Other text【note】stays", "Other text【note】stays"),
    ],
)
def test_gpt_oss_citations_and_hyphens_become_plain(written, expected):
    result = make_llm(httpx.Response(200, json=reply(written))).complete("s", [])

    assert result.text == expected


def test_an_empty_answer_is_an_error():
    llm = make_llm(httpx.Response(200, json=reply(text="", finish_reason="content_filter")))
    with pytest.raises(LLMError, match="declined"):
        llm.complete("s", [{"role": "user", "content": "q"}])


def test_network_failures_are_reported():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no route")

    llm = make_llm()
    llm._client = httpx.Client(transport=httpx.MockTransport(handler))
    with pytest.raises(LLMError, match="Couldn't reach Gemini"):
        llm.complete("s", [{"role": "user", "content": "q"}])


# ---------------------------------------------------------------- provider selection


@pytest.fixture
def keys(monkeypatch):
    """Start with no credentials at all, then let each test add the ones it needs."""
    for name in ("gemini_api_key", "groq_api_key", "anthropic_api_key", "llm_model"):
        monkeypatch.setattr(providers.settings, name, None if "key" in name else "")
    monkeypatch.setattr(providers.settings, "llm_provider", "")
    monkeypatch.setattr(providers, "credentials_available", lambda key: bool(key))
    return providers.settings


def test_no_key_means_no_assistant(keys):
    assert providers.get_llm() is None


def models_of(llm) -> list[str]:
    return [model.model for model in llm.models]


def test_every_free_model_with_a_key_backs_up_the_first(keys, monkeypatch):
    monkeypatch.setattr(keys, "gemini_api_key", "gemini-key")
    monkeypatch.setattr(keys, "groq_api_key", "groq-key")
    monkeypatch.setattr(keys, "anthropic_api_key", "claude-key")  # costs money, so not used

    llm = providers.get_llm()

    groq, gemini = providers.PROVIDERS["groq"].models, providers.PROVIDERS["gemini"].models
    assert models_of(llm) == [*groq, *gemini]
    assert llm.context_chars == 10_000  # small enough for every model in the list
    assert providers.get_llm() is llm  # the same one, so it remembers which models rest

    monkeypatch.setattr(keys, "llm_provider", "gemini")
    assert models_of(providers.get_llm()) == [*gemini, *groq]


def test_llm_model_goes_first(keys, monkeypatch):
    monkeypatch.setattr(keys, "groq_api_key", "groq-key")
    monkeypatch.setattr(keys, "llm_model", "openai/gpt-oss-20b")

    models = models_of(providers.get_llm())

    assert models == ["openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"]


def test_claude_is_used_when_chosen_or_alone(keys, monkeypatch):
    monkeypatch.setattr(keys, "anthropic_api_key", "claude-key")
    monkeypatch.setattr(keys, "llm_model", "claude-sonnet-5-5")

    alone = providers.get_llm()

    assert isinstance(alone, ClaudeLLM)
    assert alone.model == "claude-sonnet-5-5"

    monkeypatch.setattr(keys, "groq_api_key", "groq-key")
    monkeypatch.setattr(keys, "llm_provider", "claude")
    assert models_of(providers.get_llm())[:2] == ["claude-sonnet-5-5", "openai/gpt-oss-120b"]


def test_another_free_provider_steps_in_when_the_chosen_one_has_no_key(keys, monkeypatch):
    monkeypatch.setattr(keys, "gemini_api_key", "gemini-key")
    monkeypatch.setattr(keys, "llm_provider", "groq")
    assert models_of(providers.get_llm()) == [*providers.PROVIDERS["gemini"].models]
