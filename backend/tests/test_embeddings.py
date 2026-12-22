"""The Voyage AI client, run against canned HTTP responses."""

import httpx
import pytest

from app.embeddings import EmbeddingError, VoyageEmbedder
from app.models import EMBEDDING_DIMENSIONS


def make_embedder(*statuses: int, waits: list):
    queue = list(statuses)

    def handler(request: httpx.Request) -> httpx.Response:
        vector = {"index": 0, "embedding": [0.1] * EMBEDDING_DIMENSIONS}
        return httpx.Response(queue.pop(0), json={"data": [vector]})

    return VoyageEmbedder(
        "test-key", "voyage-code-4", transport=httpx.MockTransport(handler), sleep=waits.append
    )


def test_indexing_waits_out_a_rate_limit():
    waits: list[float] = []

    vectors = make_embedder(429, 429, 200, waits=waits).embed(["code"], "document")

    assert len(vectors) == 1
    assert waits == [5, 10]


def test_a_search_does_not_wait_for_a_rate_limit():
    waits: list[float] = []

    with pytest.raises(EmbeddingError, match="rate limit"):
        make_embedder(429, 200, waits=waits).embed(["where is routing?"], "query")

    assert waits == []
