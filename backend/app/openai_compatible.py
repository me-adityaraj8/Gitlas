"""Gemini and Groq, called through their OpenAI-compatible chat completions APIs.

Both services accept the request shape of OpenAI's chat completions endpoint,
so one small client covers them with plain HTTP (httpx) and no extra SDK:

    POST {base_url}/chat/completions
    Authorization: Bearer <api key>
    {"model": "...", "messages": [{"role": "system", ...}, ...],
     "max_tokens": 16000, "reasoning_effort": "low"}

The reply carries the text in choices[0].message.content and the token counts
in usage. Free tiers allow only a few requests a minute, so a 429 (too many
requests) or a temporary 5xx is retried twice, waiting as long as the server
asks (up to MAX_WAIT_SECONDS).
"""

import logging
import re
import time
from collections.abc import Callable

import httpx

from app.llm import LLMError, LLMResult

logger = logging.getLogger("gitlas.llm")

RETRIES = 2
MAX_WAIT_SECONDS = 30.0
RETRY_STATUSES = {429, 500, 502, 503, 504}


# 429 ya 5xx ke baad kitna rukna hai, yeh batata hai: server ne time bataya ho (header ya body mein)
# toh wahi, warna 2, 4... second. Isse free tier pe retry sahi time pe hota hai.
def retry_delay(response: httpx.Response, attempt: int) -> float:
    """Seconds to wait before retrying: the server's hint if it gave one, else 2, 4, ... s.

    Groq sends a retry-after header. Gemini puts a retryDelay like "37s" in the body.
    """
    header = response.headers.get("retry-after", "")
    try:
        return max(0.0, float(header))
    except ValueError:
        pass
    match = re.search(r'"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"', response.text)
    if match:
        return float(match.group(1))
    return 2.0 * 2**attempt


# One source id as gpt-oss may write it: S3, `S3` or S3†L1-L5. A citation is a bracketed list.
_ID = r"`?S\d+(?:†[^\[\]【】,;`]*)?`?"
_CITATION = re.compile(rf"[\[【]\s*({_ID}(?:[\s,;]+{_ID})*)\s*[\]】]")


# Groq ka gpt-oss model kabhi 【S3†L1-L5】, kabhi [`S3`] likhta hai, jabki poora app [S3]
# dhoondhta hai. Yahin seedha kar dete hain, warna answers, guides aur wiki ke citations click
# nahi hote.
def plain_text(text: str) -> str:
    """Undo gpt-oss's own habits: 【S3†L1-L5】 and [`S3`] become [S3], and its non-breaking hyphens
    become normal ones, so file names in answers match the real ones."""
    text = text.replace("\u2011", "-")
    return _CITATION.sub(
        lambda match: "".join(f"[{id}]" for id in re.findall(r"\bS\d+", match.group(1))), text
    )


class OpenAICompatibleLLM:
    # Gemini/Groq client ki saari settings save karta hai: URL, key, model, limits. `sleep` tests ke
    # liye hai, taaki retry ke waqt sach mein wait na karna pade.
    def __init__(
        self,
        *,
        label: str,
        key_name: str,
        base_url: str,
        api_key: str,
        model: str,
        effort: str,
        context_chars: int,
        max_parallel: int,
        max_output_tokens: int = 16_000,
        http_client: httpx.Client | None = None,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self.label = label  # "Gemini" or "Groq", for error messages
        self.key_name = key_name  # the setting that holds the key, e.g. GEMINI_API_KEY
        self.model = model
        self.effort = effort  # sent as reasoning_effort; empty leaves the provider's default
        self.context_chars = context_chars
        self.max_parallel = max_parallel
        self.max_output_tokens = max_output_tokens
        self._url = base_url.rstrip("/") + "/chat/completions"
        self._headers = {"Authorization": f"Bearer {api_key}"}
        # Answers can take a while when the model thinks first, so the read timeout is long.
        self._client = http_client or httpx.Client(timeout=httpx.Timeout(120.0, connect=10.0))
        self._sleep = sleep  # tests pass a fake so retries don't really wait

    # OpenAI jaisi request banake model ko bhejta hai aur jawab ka text aur token count nikaalta
    # hai. Khaali ya ajeeb jawab aaye toh saaf error deta hai.
    def complete(self, system: str, messages: list[dict], max_tokens: int = 16_000) -> LLMResult:
        started = time.perf_counter()
        body: dict = {
            "model": self.model,
            "messages": [{"role": "system", "content": system}, *messages],
            "max_tokens": min(max_tokens, self.max_output_tokens),
        }
        if self.effort:
            body["reasoning_effort"] = self.effort

        data = self._post(body).json()
        try:
            choice = data["choices"][0]
        except (KeyError, IndexError, TypeError):
            logger.warning("%s sent an unexpected response: %.300s", self.label, data)
            raise LLMError(f"{self.label} sent a response Gitlas couldn't read.") from None

        text = plain_text((choice.get("message") or {}).get("content") or "")
        finish_reason = choice.get("finish_reason")
        if not text.strip():
            if finish_reason in ("content_filter", "safety"):
                raise LLMError(f"{self.label} declined to answer this. Try rephrasing it.")
            raise LLMError(f"{self.label} sent an empty answer. Try again.")
        usage = data.get("usage") or {}
        return LLMResult(
            text=text,
            model=data.get("model") or self.model,
            input_tokens=usage.get("prompt_tokens") or 0,
            output_tokens=usage.get("completion_tokens") or 0,
            latency_ms=round((time.perf_counter() - started) * 1000),
            truncated=finish_reason == "length",
        )

    # Asli HTTP call yahi karta hai. Rate limit ya temporary error pe do baar retry karta hai, phir
    # bhi na chale toh _error se samajhne layak error banata hai.
    def _post(self, body: dict) -> httpx.Response:
        for attempt in range(RETRIES + 1):
            try:
                response = self._client.post(self._url, json=body, headers=self._headers)
            except httpx.TimeoutException as exc:
                raise LLMError(f"{self.label} took too long to answer. Try again.") from exc
            except httpx.HTTPError as exc:
                raise LLMError(f"Couldn't reach {self.label}. Try again.") from exc

            if response.status_code < 400:
                return response
            if response.status_code in RETRY_STATUSES and attempt < RETRIES:
                wait = retry_delay(response, attempt)
                if wait <= MAX_WAIT_SECONDS:
                    logger.info(
                        "%s answered %s; retrying in %.0f s",
                        self.label,
                        response.status_code,
                        wait,
                    )
                    self._sleep(wait)
                    continue
            raise self._error(response)
        raise AssertionError("unreachable: the loop returns or raises")

    # HTTP status ko user ke samajhne layak message mein badalta hai: galat key, model nahi mila,
    # request badi, ya limit poori (minute wali ya din wali).
    def _error(self, response: httpx.Response) -> LLMError:
        status = response.status_code
        logger.warning("%s answered %s: %.500s", self.label, status, response.text)
        if status in (401, 403):
            return LLMError(f"{self.label} rejected the server's API key. Check {self.key_name}.")
        if status == 404:
            return LLMError(f"The configured {self.label} model wasn't found. Check LLM_MODEL.")
        if status == 413:
            return LLMError(
                f"This request is bigger than {self.label}'s limit allows. "
                "Ask about something narrower."
            )
        if status == 429:
            # The error text names the limit, for example "requests per day".
            if re.search(r"per ?day", response.text, re.IGNORECASE):
                return LLMError(
                    f"{self.label}'s daily limit for this model was reached. Try again after it "
                    "resets, or choose another model with LLM_MODEL."
                )
            return LLMError(
                f"{self.label}'s rate limit was reached. Free tiers allow only a few "
                "requests a minute, so try again shortly."
            )
        if status >= 500:
            return LLMError(f"{self.label} is having problems right now. Try again shortly.")
        return LLMError(f"{self.label} couldn't process this request.")
