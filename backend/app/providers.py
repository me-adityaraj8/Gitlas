"""Clients for outside services, provided to endpoints as FastAPI dependencies.

Endpoints ask for these instead of creating clients themselves, so tests can
swap in fakes with `app.dependency_overrides[get_github_client] = ...`.
A function returns None when its API key isn't configured; the feature that
needs it is then turned off with a clear message instead of crashing.
"""

from app.config import settings
from app.embeddings import Embedder, VoyageEmbedder
from app.github_client import GitHubClient


def get_github_client() -> GitHubClient:
    return GitHubClient(token=settings.github_token)


def get_embedder() -> Embedder | None:
    if not settings.voyage_api_key:
        return None
    return VoyageEmbedder(api_key=settings.voyage_api_key, model=settings.embedding_model)
