"""Clients for outside services, provided to endpoints as FastAPI dependencies.

Endpoints ask for these instead of creating clients themselves, so tests can
swap in fakes with `app.dependency_overrides[get_github_client] = ...`.
A function returns None when its API key isn't configured; the feature that
needs it is then turned off with a clear message instead of crashing.
"""

from dataclasses import dataclass
from functools import lru_cache

from app.config import settings
from app.embeddings import Embedder, VoyageEmbedder
from app.fallback import FallbackLLM
from app.github_client import GitHubClient
from app.llm import LLM, ClaudeLLM, credentials_available
from app.oauth import GitHubOAuth, GoogleOAuth, OAuthClient
from app.openai_compatible import OpenAICompatibleLLM


@dataclass(frozen=True)
class Provider:
    label: str
    key_name: str  # the setting that holds its API key
    base_url: str  # for OpenAI-compatible APIs; Claude uses its own SDK
    models: tuple[str, ...]  # best first; each has its own free limit
    effort: str  # default effort: how hard the model thinks before answering
    context_chars: int  # characters of code sent with one request
    max_parallel: int  # requests to run at once
    max_output_tokens: int  # the most a reply may use, thinking included


# Order and limits checked against the providers' documentation and with real questions on
# 22 December 2026: Groq's models answered in 1 to 3 seconds, Gemini's were often overloaded.
# Groq's free tier allows each model 8,000 tokens a minute and 100 requests a day, and a
# request whose prompt plus reply could exceed the first is refused, so prompts stay small.
PROVIDERS = {
    "groq": Provider(
        "Groq",
        "GROQ_API_KEY",
        "https://api.groq.com/openai/v1",
        ("openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"),
        "low",
        10_000,
        1,
        3_500,
    ),
    "gemini": Provider(
        "Gemini",
        "GEMINI_API_KEY",
        "https://generativelanguage.googleapis.com/v1beta/openai",
        ("gemini-4-hydrogen", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"),
        "low",
        40_000,
        3,
        16_000,
    ),
    "claude": Provider(
        "Claude", "ANTHROPIC_API_KEY", "", ("claude-opus-5-5",), "medium", 40_000, 4, 16_000
    ),
}


# GitHub client banata hai (token ya OAuth app ho toh uske saath, limit zyada milti hai). Routes ise
# Depends se lete hain, isliye tests isko fake client se badal sakte hain.
def get_github_client() -> GitHubClient:
    app = None
    if settings.github_client_id and settings.github_client_secret:
        app = (settings.github_client_id, settings.github_client_secret)
    return GitHubClient(token=settings.github_token, app=app)


# "Continue with GitHub/Google" ke clients deta hai, sirf unke jinki id aur secret dono set hain
# (baaki ka button hi nahi dikhta). User ko hamesha pehle frontend origin pe wapas bheja jaata hai.
def get_oauth_clients() -> dict[str, OAuthClient]:
    """The sign-in providers this server is set up for, by name."""
    apps = {
        "github": (GitHubOAuth, settings.github_client_id, settings.github_client_secret),
        "google": (GoogleOAuth, settings.google_client_id, settings.google_client_secret),
    }
    if not settings.cors_origins:
        return {}
    origin = settings.cors_origins[0].rstrip("/")
    return {
        name: client(client_id, secret, redirect_uri=f"{origin}/sign-in/{name}")
        for name, (client, client_id, secret) in apps.items()
        if client_id and secret
    }


# Voyage key ho toh embeddings banane wala client deta hai, warna None. None ka matlab: semantic
# search band, baaki app chalta rahega.
def get_embedder() -> Embedder | None:
    if not settings.voyage_api_key:
        return None
    return VoyageEmbedder(api_key=settings.voyage_api_key, model=settings.embedding_model)


# Batata hai ki answers ke liye kaunse providers, kis order mein use honge: LLM_PROVIDER wala pehle,
# phir baaki free wale jinki key hai. Claude paise leta hai, isliye woh sirf tab aata hai jab use
# chuna gaya ho ya koi aur key hi na ho. Khaali list ka matlab assistant band.
def llm_providers() -> list[str]:
    """Providers to use, in order: LLM_PROVIDER first, then the free ones that have a key.

    Claude costs money, so it never steps in by itself: it is used when it is chosen, or
    when it is the only one with credentials."""
    free = [
        name
        for name, key in (("groq", settings.groq_api_key), ("gemini", settings.gemini_api_key))
        if key
    ]
    claude = credentials_available(settings.anthropic_api_key)
    if claude and (settings.llm_provider == "claude" or not free):
        return ["claude", *free]
    return sorted(free, key=lambda name: name != settings.llm_provider)


# Settings ke hisaab se model deta hai. Har AI feature (answers, guides, wiki) isi se model leta
# hai, isliye unhe pata hi nahi ki kaun sa provider ya kitne models peeche hain.
def get_llm() -> LLM | None:
    names = llm_providers()
    if not names:
        return None
    return _build_llm(
        tuple(names),
        settings.llm_model,
        settings.llm_effort,
        settings.groq_api_key,
        settings.gemini_api_key,
        settings.anthropic_api_key,
    )


# Saare models ke clients ek baar banata hai aur yaad rakhta hai (lru_cache). Yaad rakhna zaroori
# hai, warna har request pe FallbackLLM bhool jaata ki kaunsa model abhi busy hai.
@lru_cache(maxsize=1)
def _build_llm(
    names: tuple[str, ...],
    first_model: str,
    first_effort: str,
    groq_key: str | None,
    gemini_key: str | None,
    claude_key: str | None,
) -> LLM:
    """One client per model, in the order they are tried. LLM_MODEL and LLM_EFFORT apply to
    the first provider."""
    clients: list[LLM] = []
    for name in names:
        provider = PROVIDERS[name]
        models, effort = provider.models, provider.effort
        if name == names[0]:
            models = tuple(dict.fromkeys([first_model or models[0], *models]))
            effort = first_effort or effort
        if name == "claude":
            clients.append(ClaudeLLM(api_key=claude_key, model=models[0], effort=effort))
            continue
        clients += [
            OpenAICompatibleLLM(
                label=provider.label,
                key_name=provider.key_name,
                base_url=provider.base_url,
                api_key=(groq_key if name == "groq" else gemini_key) or "",
                model=model,
                effort=effort,
                context_chars=provider.context_chars,
                max_parallel=provider.max_parallel,
                max_output_tokens=provider.max_output_tokens,
            )
            for model in models
        ]
    return FallbackLLM(clients) if len(clients) > 1 else clients[0]
