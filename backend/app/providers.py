"""Clients for outside services, provided to endpoints as FastAPI dependencies.

Endpoints ask for these instead of creating clients themselves, so tests can
swap in fakes with `app.dependency_overrides[get_github_client] = ...`.
A function returns None when its API key isn't configured; the feature that
needs it is then turned off with a clear message instead of crashing.
"""

from dataclasses import dataclass

from app.config import settings
from app.embeddings import Embedder, VoyageEmbedder
from app.github_client import GitHubClient
from app.github_oauth import GitHubOAuth
from app.llm import LLM, ClaudeLLM, credentials_available
from app.openai_compatible import OpenAICompatibleLLM


@dataclass(frozen=True)
class Provider:
    label: str
    key_name: str  # the setting that holds its API key
    base_url: str  # for OpenAI-compatible APIs; Claude uses its own SDK
    model: str  # default model
    effort: str  # default effort: how hard the model thinks before answering
    context_chars: int  # characters of code sent with one request
    max_parallel: int  # requests to run at once
    max_output_tokens: int  # the most a reply may use, thinking included


# Defaults checked against each provider's documentation in December 2026.
# Groq's free tier allows 8,000 tokens a minute, and a request whose prompt plus
# reply could exceed that is refused, so Groq gets less code and shorter replies.
PROVIDERS = {
    "gemini": Provider(
        "Gemini",
        "GEMINI_API_KEY",
        "https://generativelanguage.googleapis.com/v1beta/openai",
        "gemini-3.8-flash",
        "low",
        40_000,
        3,
        16_000,
    ),
    "groq": Provider(
        "Groq",
        "GROQ_API_KEY",
        "https://api.groq.com/openai/v1",
        "openai/gpt-oss-120b",
        "low",
        10_000,
        1,
        3_500,
    ),
    "claude": Provider(
        "Claude", "ANTHROPIC_API_KEY", "", "claude-opus-5-5", "medium", 40_000, 4, 16_000
    ),
}


# GitHub client banata hai (token ho toh uske saath, rate limit zyada milti hai). Routes ise Depends
# se lete hain, isliye tests isko fake client se badal sakte hain.
def get_github_client() -> GitHubClient:
    return GitHubClient(token=settings.github_token)


# "Continue with GitHub" ka client deta hai, ya None agar OAuth app ki id aur secret set nahi hain
# (tab button hi nahi dikhta). GitHub user ko hamesha pehle frontend origin pe wapas bhejta hai.
def get_github_oauth() -> GitHubOAuth | None:
    if not (settings.github_client_id and settings.github_client_secret and settings.cors_origins):
        return None
    return GitHubOAuth(
        client_id=settings.github_client_id,
        client_secret=settings.github_client_secret,
        redirect_uri=f"{settings.cors_origins[0].rstrip('/')}/sign-in/github",
    )


# Voyage key ho toh embeddings banane wala client deta hai, warna None. None ka matlab: semantic
# search band, baaki app chalta rahega.
def get_embedder() -> Embedder | None:
    if not settings.voyage_api_key:
        return None
    return VoyageEmbedder(api_key=settings.voyage_api_key, model=settings.embedding_model)


# Decide karta hai ki answers kaun sa model likhega: LLM_PROVIDER set ho toh wahi, warna Gemini,
# Groq, Claude mein se pehla jiski key ho. None ka matlab assistant band.
def llm_provider() -> str | None:
    """The provider that writes answers: LLM_PROVIDER when set, otherwise the first one,
    in the order Gemini, Groq, Claude, that has credentials. None turns the assistant off."""
    available = {
        "gemini": bool(settings.gemini_api_key),
        "groq": bool(settings.groq_api_key),
        "claude": credentials_available(settings.anthropic_api_key),
    }
    if settings.llm_provider:
        return settings.llm_provider if available[settings.llm_provider] else None
    return next((name for name, ready in available.items() if ready), None)


# Chune gaye provider ka client bana ke deta hai, model aur effort settings ke saath. Har AI feature
# (answers, guides, wiki) isi se model leta hai, isliye unhe pata hi nahi ki kaun sa provider hai.
def get_llm() -> LLM | None:
    name = llm_provider()
    if name is None:
        return None
    provider = PROVIDERS[name]
    model = settings.llm_model or provider.model
    effort = settings.llm_effort or provider.effort
    if name == "claude":
        return ClaudeLLM(api_key=settings.anthropic_api_key, model=model, effort=effort)
    api_key = settings.gemini_api_key if name == "gemini" else settings.groq_api_key
    return OpenAICompatibleLLM(
        label=provider.label,
        key_name=provider.key_name,
        base_url=provider.base_url,
        api_key=api_key or "",
        model=model,
        effort=effort,
        context_chars=provider.context_chars,
        max_parallel=provider.max_parallel,
        max_output_tokens=provider.max_output_tokens,
    )
