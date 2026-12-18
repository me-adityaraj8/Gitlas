"""The Claude wrapper, run against canned streaming responses instead of the real API."""

import json

import httpx2  # the HTTP library the Anthropic SDK is built on
import pytest

from app.llm import FALLBACK_BETA, ClaudeLLM, LLMError


def sse(*events: dict) -> bytes:
    return "".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events).encode()


def stream_body(text: str, stop_reason: str = "end_turn") -> bytes:
    return sse(
        {
            "type": "message_start",
            "message": {
                "id": "msg_1",
                "type": "message",
                "role": "assistant",
                "model": "claude-opus-5-5",
                "content": [],
                "stop_reason": None,
                "stop_sequence": None,
                "usage": {"input_tokens": 120, "output_tokens": 1},
            },
        },
        {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}},
        {
            "type": "content_block_delta",
            "index": 0,
            "delta": {"type": "text_delta", "text": text},
        },
        {"type": "content_block_stop", "index": 0},
        {
            "type": "message_delta",
            "delta": {"stop_reason": stop_reason, "stop_sequence": None},
            "usage": {"output_tokens": 42},
        },
        {"type": "message_stop"},
    )


def make_llm(body: bytes, status: int = 200, seen: list | None = None) -> ClaudeLLM:
    def handler(request: httpx2.Request) -> httpx2.Response:
        if seen is not None:
            seen.append(request)
        headers = {"content-type": "text/event-stream" if status == 200 else "application/json"}
        return httpx2.Response(status, content=body, headers=headers)

    client = httpx2.Client(transport=httpx2.MockTransport(handler))
    return ClaudeLLM(
        api_key="test-key", model="claude-opus-5-5", effort="medium", http_client=client
    )


def test_sends_effort_and_refusal_fallback_and_reads_text():
    seen: list[httpx2.Request] = []
    llm = make_llm(stream_body("Answer [S1]\n\nEvidence: sufficient"), seen=seen)

    result = llm.complete("system rules", [{"role": "user", "content": "question"}])

    assert result.text == "Answer [S1]\n\nEvidence: sufficient"
    assert (result.input_tokens, result.output_tokens) == (120, 42)
    assert result.model == "claude-opus-5-5"
    body = json.loads(seen[0].content)
    assert body["model"] == "claude-opus-5-5"
    assert body["output_config"] == {"effort": "medium"}
    assert body["fallbacks"] == "default"
    assert body["stream"] is True
    assert "thinking" not in body  # always on for this model; effort controls it
    assert FALLBACK_BETA in seen[0].headers["anthropic-beta"]


def test_refusals_become_a_clear_error():
    llm = make_llm(stream_body("", stop_reason="refusal"))

    with pytest.raises(LLMError, match="declined"):
        llm.complete("system", [{"role": "user", "content": "question"}])


def test_bad_credentials_become_a_clear_error():
    error = {"type": "error", "error": {"type": "authentication_error", "message": "bad key"}}
    llm = make_llm(json.dumps(error).encode(), status=401)

    with pytest.raises(LLMError, match="credentials"):
        llm.complete("system", [{"role": "user", "content": "question"}])
