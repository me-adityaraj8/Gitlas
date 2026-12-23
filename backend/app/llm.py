"""The model interface every AI feature uses, and its Claude implementation.

`LLM` is the interface: one method, `complete`, sends a system prompt and
messages and returns the text with token usage and latency. Three classes
implement it: ClaudeLLM here (the official Anthropic SDK), OpenAICompatibleLLM
in app/openai_compatible.py (Groq and Gemini), and FallbackLLM in
app/fallback.py, which tries several of the others in order.
app/providers.py builds them from the settings.

Details worth knowing about ClaudeLLM:

- Model claude-opus-5-5. Thinking is always on for this model; we set the
  effort level (how hard it thinks) instead.
- We stream the response and wait for the final message. Long answers then
  can't hit an HTTP timeout halfway.
- Refusal fallback is on (beta "server-side-fallback-2026-07-01" with
  fallbacks="default"): if a safety check declines a request, the API retries
  it on a fallback model in the same call. If it is still declined,
  stop_reason is "refusal".
- Only "text" blocks are read from the response; thinking blocks are skipped.
- The SDK already retries temporary failures (twice by default), so there is
  no retry loop here.
- The SDK is imported inside the class, not at the top: loading it is a third of
  the server's start time, and most setups never use Claude.
"""

import logging
import os
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

logger = logging.getLogger("gitlas.llm")

FALLBACK_BETA = "server-side-fallback-2026-07-01"


class LLMError(Exception):
    """The model call failed. The message is safe to show to users."""

    # Error ke saath yeh bhi yaad rakhta hai ki model ko kitni der baad dobara try karna hai. 0 ka
    # matlab: dikkat sirf isi sawaal mein thi, model theek hai.
    def __init__(self, message: str, retry_after: float = 0.0) -> None:
        super().__init__(message)
        self.retry_after = retry_after  # seconds the model should be left alone


@dataclass
class LLMResult:
    text: str
    model: str  # the model that actually answered (a fallback model, if one was used)
    input_tokens: int
    output_tokens: int
    latency_ms: int
    truncated: bool = False


class LLM(Protocol):
    # How many characters of code to send with one request, and how many requests
    # may run at once. Free tiers allow much less than paid ones.
    context_chars: int
    max_parallel: int

    # Yeh sirf interface hai (TypeScript interface jaisa): har model class mein yeh method hona
    # chahiye. Isi ki wajah se Claude, Gemini aur Groq ek doosre ki jagah use ho sakte hain.
    def complete(
        self, system: str, messages: list[dict], max_tokens: int = 16_000
    ) -> LLMResult: ...


# Check karta hai ki Claude ke liye koi login hai ya nahi: API key, token, ya `ant auth login` ka
# saved profile. Kuch na ho toh Claude provider nahi chuna jaata.
def credentials_available(api_key: str | None) -> bool:
    """True when the SDK has something to authenticate with: an API key, a token,
    or a profile saved by `ant auth login`."""
    return bool(
        api_key
        or os.environ.get("ANTHROPIC_AUTH_TOKEN")
        or os.environ.get("ANTHROPIC_PROFILE")
        or (Path.home() / ".config" / "anthropic").is_dir()
    )


class ClaudeLLM:
    context_chars = 40_000  # about 13K tokens of code
    max_parallel = 4

    # Anthropic SDK ka client banata hai. Key na di ho toh SDK khud token ya login profile dhoondhta
    # hai; tests `http_client` deke network ko fake kar dete hain.
    def __init__(self, api_key: str | None, model: str, effort: str, http_client=None) -> None:
        import anthropic

        # With no key, the SDK looks for ANTHROPIC_AUTH_TOKEN or an `ant auth login` profile.
        # `http_client` lets tests replace the network with canned responses.
        options = {"http_client": http_client} if http_client else {}
        if api_key:
            options["api_key"] = api_key
        self._client = anthropic.Anthropic(**options)
        self.model = model
        self.effort = effort

    # Claude ko system prompt aur messages bhejke jawab laata hai. Stream use karta hai taaki lambe
    # jawab timeout na hon, aur har SDK error ko user ke samajhne layak message mein badalta hai.
    def complete(self, system: str, messages: list[dict], max_tokens: int = 16_000) -> LLMResult:
        import anthropic

        started = time.perf_counter()
        try:
            with self._client.beta.messages.stream(
                model=self.model,
                max_tokens=max_tokens,
                system=system,
                messages=messages,
                output_config={"effort": self.effort},
                betas=[FALLBACK_BETA],
                fallbacks="default",
            ) as stream:
                message = stream.get_final_message()
        except anthropic.AuthenticationError as exc:
            raise LLMError(
                "Claude rejected the server's credentials. Check ANTHROPIC_API_KEY."
            ) from exc
        except anthropic.PermissionDeniedError as exc:
            raise LLMError("The server's Claude credentials can't use this model.") from exc
        except anthropic.NotFoundError as exc:
            raise LLMError("The configured Claude model wasn't found. Check LLM_MODEL.") from exc
        except anthropic.RateLimitError as exc:
            message = "Claude is limiting requests right now. Try again in a minute."
            raise LLMError(message, retry_after=60) from exc
        except anthropic.BadRequestError as exc:
            logger.warning("Claude rejected a request: %s", exc)
            raise LLMError("Claude couldn't process this request.") from exc
        except anthropic.APIStatusError as exc:
            message = "Claude is having problems right now. Try again shortly."
            raise LLMError(message, retry_after=60) from exc
        except anthropic.APIConnectionError as exc:  # includes timeouts
            raise LLMError("Couldn't reach Claude. Try again.") from exc

        if message.stop_reason == "refusal":
            raise LLMError("Claude declined to answer this. Try rephrasing the question.")
        text = "".join(block.text for block in message.content if block.type == "text")
        return LLMResult(
            text=text,
            model=message.model,
            input_tokens=message.usage.input_tokens,
            output_tokens=message.usage.output_tokens,
            latency_ms=round((time.perf_counter() - started) * 1000),
            truncated=message.stop_reason == "max_tokens",
        )
