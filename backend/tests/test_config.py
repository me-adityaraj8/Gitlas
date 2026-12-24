"""Settings: keys are cleaned up when they are read."""

import pytest

from app.config import Settings


@pytest.mark.parametrize("pasted", [" abc123", "abc123 ", " abc123\n"])
def test_spaces_around_a_key_are_dropped(monkeypatch, pasted):
    # A .env file forgives `KEY= abc123`, but a hosting platform keeps the space.
    monkeypatch.setenv("GOOGLE_CLIENT_ID", pasted)
    monkeypatch.setenv("GEMINI_API_KEY", pasted)

    settings = Settings(_env_file=None)

    assert settings.google_client_id == "abc123"
    assert settings.gemini_api_key == "abc123"


@pytest.mark.parametrize("empty", ["", "  "])
def test_an_empty_key_counts_as_missing(monkeypatch, empty):
    monkeypatch.setenv("GROQ_API_KEY", empty)

    assert Settings(_env_file=None).groq_api_key is None
