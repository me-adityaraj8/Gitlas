"""Embeddings: turning text into vectors so that similar meaning means nearby vectors.

We call Voyage AI's embeddings API (model voyage-code-4, trained on code).
Documents (code chunks) and queries are embedded with different `input_type`s,
which Voyage uses to make a question land near the code that answers it.

API reference: POST https://api.voyageai.com/v1/embeddings
"""

import logging
import time
from collections.abc import Callable
from typing import Protocol

import httpx

from app.models import EMBEDDING_DIMENSIONS

logger = logging.getLogger("gitlas.embeddings")

VOYAGE_URL = "https://api.voyageai.com/v1/embeddings"
MAX_TEXTS_PER_REQUEST = 1_000  # Voyage's limit
MAX_CHARS_PER_TEXT = 48_000  # well under the model's 32K-token context


class EmbeddingError(Exception):
    """Embedding failed. The message is safe to show to users."""


class Embedder(Protocol):
    """Anything with this method can embed text (tests use a fake one)."""

    model: str

    # Interface: jis class mein yeh method ho woh text ko vectors mein badal sakti hai. Isi wajah se
    # tests asli Voyage ki jagah fake embedder use kar paate hain.
    def embed(self, texts: list[str], input_type: str) -> list[list[float]]: ...


class VoyageEmbedder:
    # Voyage AI ka HTTP client banata hai, API key header ke saath. `sleep` aur `transport` tests ke
    # liye hain, taaki na network chahiye na asli wait.
    def __init__(
        self,
        api_key: str,
        model: str,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
        max_retries: int = 8,
    ) -> None:
        self.model = model
        self._sleep = sleep  # tests replace this so they don't wait
        self._max_retries = max_retries
        self._http = httpx.Client(
            headers={"Authorization": f"Bearer {api_key}"},
            transport=transport,
        )

    # HTTP client ke khule connections band karta hai jab kaam ho jaaye.
    def close(self) -> None:
        self._http.close()

    # Ek request mein 1,000 tak texts ko vectors mein badalta hai. Indexing ("document") rate limit
    # pe rukke retry karti hai. Sawaal ya search ("query") turant fail hota hai, kyunki user saamne
    # wait kar raha hai; tab search.py keyword search pe chala jaata hai.
    def embed(self, texts: list[str], input_type: str) -> list[list[float]]:
        """Embed up to 1,000 texts in one request. input_type is "document" (indexing, which
        waits out rate limits) or "query" (someone is waiting, so it fails at once)."""
        waiting = input_type == "query"
        retries = 0 if waiting else self._max_retries
        timeout = httpx.Timeout(10.0 if waiting else 60.0, connect=10.0)
        body = {
            "input": [text[:MAX_CHARS_PER_TEXT] for text in texts],
            "model": self.model,
            "input_type": input_type,
            "truncation": True,  # cut overlong texts instead of failing
        }
        for attempt in range(retries + 1):
            try:
                response = self._http.post(VOYAGE_URL, json=body, timeout=timeout)
            except httpx.HTTPError as exc:
                raise EmbeddingError("Couldn't reach Voyage AI.") from exc

            if response.status_code == 200:
                return _vectors(response.json(), len(texts))
            if response.status_code in (429, 500, 502, 503, 504) and attempt < retries:
                # Rate limited or a temporary server problem: wait, then try again.
                retry_after = response.headers.get("retry-after", "")
                delay = float(retry_after) if retry_after.isdigit() else min(60, 5 * 2**attempt)
                logger.info("Voyage AI returned %s; retrying in %ss", response.status_code, delay)
                self._sleep(delay)
                continue
            if response.status_code in (401, 403):
                raise EmbeddingError("Voyage AI rejected the API key. Check VOYAGE_API_KEY.")
            if response.status_code == 429:
                raise EmbeddingError("Voyage AI's rate limit was reached")
            raise EmbeddingError(f"Voyage AI returned an error ({response.status_code}).")
        raise EmbeddingError("Voyage AI didn't respond successfully.")  # not reached


# Voyage ke jawab se vectors nikaal ke sahi order mein lagata hai, aur check karta hai ki ginti aur
# size (dimensions) sahi hai. Galat shape ka vector DB mein jaata toh search bigad jaata.
def _vectors(data: dict, expected: int) -> list[list[float]]:
    items = sorted(data.get("data", []), key=lambda item: item["index"])
    vectors = [item["embedding"] for item in items]
    if len(vectors) != expected or any(len(v) != EMBEDDING_DIMENSIONS for v in vectors):
        raise EmbeddingError("Voyage AI returned vectors of an unexpected shape.")
    return vectors


# Text ke tokens ka andaaza lagata hai (code mein lagbhag 3 characters = 1 token). Batches banane
# mein kaam aata hai, asli ginti ki zarurat nahi.
def estimate_tokens(text: str) -> int:
    """A rough count: code averages about 3 characters per token."""
    return len(text) // 3 + 1


# Chunks ko aise groups mein baantta hai ki har request token budget ke andar rahe. Isse Voyage ki
# per-minute limit kam tootti hai aur ek bada request fail nahi hota.
def make_batches(texts: list[str], max_tokens: int) -> list[list[int]]:
    """Group text positions into requests that stay under a token budget."""
    batches: list[list[int]] = []
    current: list[int] = []
    current_tokens = 0
    for position, text in enumerate(texts):
        tokens = min(estimate_tokens(text), estimate_tokens("x" * MAX_CHARS_PER_TEXT))
        too_big = current_tokens + tokens > max_tokens or len(current) >= MAX_TEXTS_PER_REQUEST
        if current and too_big:
            batches.append(current)
            current, current_tokens = [], 0
        current.append(position)
        current_tokens += tokens
    if current:
        batches.append(current)
    return batches


# Chunk ke code ke upar file ka path aur symbol ka naam jodta hai, phir wahi embed hota hai. Isse
# vector ko pata rehta hai ki code kahan ka hai, aur search behtar hoti hai.
def document_text(path: str, symbol: str | None, content: str) -> str:
    """What we embed for a chunk: its location and name help the vector carry context."""
    header = f"File: {path}" + (f"\nSymbol: {symbol}" if symbol else "")
    return f"{header}\n\n{content}"
