"""The Gemini/Groq client and provider selection, run against canned HTTP responses."""

import json

import httpx
import pytest

from app import providers
from app.llm import ClaudeLLM, LLMError
from app.openai_compatible import OpenAICompatibleLLM, retry_delay


def reply(text: str = "Answer [S1]", finish_reason: str = "stop") -> dict:
    return {
        "model": "gemini-3.8-flash",
        "choices": [
            {"message": {"role": "assistant", "content": text}, "finish_reason": finish_reason}
        ],
        "usage": {"prompt_tokens": 900, "completion_tokens": 60},
    }


def make_llm(*responses: httpx.Response, seen: list | None = None, waits: list | None = None):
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
        sleep=(waits.append if waits is not None else lambda seconds: None),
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


def test_rate_limits_are_retried_after_the_servers_delay():
    waits: list[float] = []
    llm = make_llm(
        httpx.Response(429, headers={"retry-after": "7"}, json={"error": "slow down"}),
        httpx.Response(200, json=reply("Second try")),
        waits=waits,
    )

    assert llm.complete("s", [{"role": "user", "content": "q"}]).text == "Second try"
    assert waits == [7.0]


def test_long_waits_give_up_with_a_clear_message():
    llm = make_llm(httpx.Response(429, headers={"retry-after": "120"}, json={}))
    with pytest.raises(LLMError, match="rate limit"):
        llm.complete("s", [{"role": "user", "content": "q"}])


def test_gemini_retry_delay_is_read_from_the_body():
    body = '[{"error": {"details": [{"retryDelay": "37s"}]}}]'
    assert retry_delay(httpx.Response(429, text=body), attempt=0) == 37.0
    assert retry_delay(httpx.Response(503, text="busy"), attempt=1) == 4.0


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
    responses = [httpx.Response(status, json={"error": "nope"}) for _ in range(3)]
    llm = make_llm(*responses)
    with pytest.raises(LLMError, match=message):
        llm.complete("s", [{"role": "user", "content": "q"}])


@pytest.mark.parametrize(
    ("written", "expected"),
    [
        ("It reads the log【S3†L1-L5】.", "It reads the log[S3]."),
        ("Both【S1】 and 【S2†L1-L9, S4†L3】", "Both[S1] and [S2][S4]"),
        ("Set up [`S1`][`S4`], then [`S2`, `S3†L4`]", "Set up [S1][S4], then [S2][S3]"),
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


def test_the_first_provider_with_a_key_is_used(keys, monkeypatch):
    monkeypatch.setattr(keys, "groq_api_key", "groq-key")
    monkeypatch.setattr(keys, "anthropic_api_key", "claude-key")

    llm = providers.get_llm()

    assert isinstance(llm, OpenAICompatibleLLM)
    assert (llm.label, llm.model) == ("Groq", "openai/gpt-oss-120b")
    assert (llm.context_chars, llm.max_output_tokens) == (10_000, 3_500)


def test_llm_provider_and_model_override_the_defaults(keys, monkeypatch):
    monkeypatch.setattr(keys, "gemini_api_key", "gemini-key")
    monkeypatch.setattr(keys, "anthropic_api_key", "claude-key")
    monkeypatch.setattr(keys, "llm_provider", "claude")
    monkeypatch.setattr(keys, "llm_model", "claude-sonnet-5-5")

    llm = providers.get_llm()

    assert isinstance(llm, ClaudeLLM)
    assert llm.model == "claude-sonnet-5-5"


def test_a_chosen_provider_without_a_key_turns_the_assistant_off(keys, monkeypatch):
    monkeypatch.setattr(keys, "gemini_api_key", "gemini-key")
    monkeypatch.setattr(keys, "llm_provider", "groq")
    assert providers.get_llm() is None
