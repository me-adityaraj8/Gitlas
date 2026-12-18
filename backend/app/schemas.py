"""Pydantic models that define the JSON the API accepts and returns."""

from typing import Literal

from pydantic import BaseModel


class HealthOut(BaseModel):
    status: Literal["ok", "degraded"]
    database: Literal["up", "down"]
    semantic_search: bool  # true when an embeddings API key is configured
    assistant: bool  # true when an LLM API key is configured
