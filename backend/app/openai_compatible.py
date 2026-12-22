"""Groq and Gemini, called through their OpenAI-compatible chat completions APIs.

Both services accept the request shape of OpenAI's chat completions endpoint,
so one small client covers them with plain HTTP (httpx) and no extra SDK:

    POST {base_url}/chat/completions
    Authorization: Bearer <api key>
    {"model": "...", "messages": [{"role": "system", ...}, ...],
     "max_tokens": 16000, "reasoning_effort": "low"}

The reply carries the text in choices[0].message.content and the token counts
in usage. Free tiers allow only a few requests a minute, so failures are normal:
an LLMError says how long to leave the model alone, and app/fallback.py asks
another model meanwhile.
"""

import logging
import re
import time

import httpx

from app.llm import LLMError, LLMResult

logger = logging.getLogger("gitlas.llm")

READ_TIMEOUT_SECONDS = 20.0  # a healthy model answers in 1 to 10 seconds

# How long to leave a model alone after a failure, in seconds.
REST_BUSY = 60.0
REST_SLOW = 300.0  # it kept someone waiting, so don't let the next person wait too
REST_DAILY_LIMIT = 1_800.0
REST_WRONG_SETUP = 3_600.0  # a wrong key or model name doesn't fix itself


# 429 ya 5xx ke baad model ko kitni der chhodna hai: server ne time bataya ho (header ya body mein)
# toh wahi, warna default.
def retry_delay(response: httpx.Response, default: float = REST_BUSY) -> float:
    """Seconds until the model may be tried again: the server's hint if it gave one.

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
    return default


# One source id as gpt-oss may write it: S3, `S3`, **S3** or S3†L1-L5. A citation is a bracketed
# list of them.
_ID = r"[`*]*S\d+(?:†[^\[\]【】,;`*]*)?[`*]*"
_CITATION = re.compile(rf"[\[【]\s*({_ID}(?:[\s,;]+{_ID})*)\s*[\]】]")


# Groq ka gpt-oss model kabhi 【S3†L1-L5】, kabhi [`S3`] likhta hai, jabki poora app [S3]
# dhoondhta hai. Yahin seedha kar dete hain, warna answers, guides aur wiki ke citations click
# nahi hote.
def plain_text(text: str) -> str:
    """Undo gpt-oss's own habits: 【S3†L1-L5】, [`S3`] and [**S3**] become [S3], its non-breaking
    hyphens become normal ones, so file names in answers match the real ones, and its invisible
    zero-width spaces go."""
    text = text.replace("\u2011", "-").replace("\u200b", "")
    return _CITATION.sub(
        lambda match: "".join(f"[{id}]" for id in re.findall(r"\bS\d+", match.group(1))), text
    )


class OpenAICompatibleLLM:
    # Groq/Gemini client ki saari settings save karta hai: URL, key, model, limits. `http_client`
    # tests ke liye hai, taaki asli network use na ho.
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
        self._client = http_client or httpx.Client(
            timeout=httpx.Timeout(READ_TIMEOUT_SECONDS, connect=10.0)
        )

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

    # Asli HTTP call yahi karta hai. Fail ho toh turant error deta hai (retry nahi), kyunki doosra
    # model poochna is model ka wait karne se tez hai.
    def _post(self, body: dict) -> httpx.Response:
        try:
            response = self._client.post(self._url, json=body, headers=self._headers)
        except httpx.TimeoutException as exc:
            message = f"{self.label} took too long to answer. Try again."
            raise LLMError(message, retry_after=REST_SLOW) from exc
        except httpx.HTTPError as exc:
            message = f"Couldn't reach {self.label}. Try again."
            raise LLMError(message, retry_after=REST_BUSY) from exc
        if response.status_code >= 400:
            raise self._error(response)
        return response

    # HTTP status ko user ke samajhne layak message mein badalta hai: galat key, model nahi mila,
    # request badi, ya limit poori (minute wali ya din wali).
    def _error(self, response: httpx.Response) -> LLMError:
        status = response.status_code
        logger.warning("%s (%s) answered %s: %.300s", self.label, self.model, status, response.text)
        if status in (401, 403):
            return LLMError(
                f"{self.label} rejected the server's API key. Check {self.key_name}.",
                retry_after=REST_WRONG_SETUP,
            )
        if status == 404:
            return LLMError(
                f"The configured {self.label} model wasn't found. Check LLM_MODEL.",
                retry_after=REST_WRONG_SETUP,
            )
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
                    "resets, or choose another model with LLM_MODEL.",
                    retry_after=max(retry_delay(response), REST_DAILY_LIMIT),
                )
            return LLMError(
                f"{self.label}'s rate limit was reached. Free tiers allow only a few "
                "requests a minute, so try again shortly.",
                retry_after=retry_delay(response),
            )
        if status >= 500:
            return LLMError(
                f"{self.label} is having problems right now. Try again shortly.",
                retry_after=retry_delay(response),
            )
        return LLMError(f"{self.label} couldn't process this request.")
