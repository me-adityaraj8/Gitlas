"""Application settings, read from environment variables (and a local .env file).

Every value has a safe default for local development except the API keys,
which stay empty until you add them. See backend/.env.example.
"""

from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Infrastructure
    database_url: str = "postgresql+psycopg://gitlas:gitlas@localhost:5433/gitlas"
    # Comma-separated list of browser origins allowed to call the API.
    frontend_origins: str = "http://localhost:5173"
    log_level: str = "INFO"
    # The header where the host's proxy puts the visitor's address (Vercel: X-Real-IP). Set it
    # only when the host always overwrites that header, or visitors could fake it.
    client_ip_header: str = ""
    # How many seconds the host lets a request and its background work run (Vercel: 300).
    # 0 means no limit: one server that stays on, like the one on your computer.
    job_seconds: int = 0

    # External services (all optional; features that need a missing key are disabled)
    github_token: str | None = None
    # A GitHub OAuth app, for "Continue with GitHub". Both are needed.
    github_client_id: str | None = None
    github_client_secret: str | None = None
    # A Google OAuth client, for "Continue with Google". Both are needed.
    google_client_id: str | None = None
    google_client_secret: str | None = None
    voyage_api_key: str | None = None
    gemini_api_key: str | None = None
    groq_api_key: str | None = None
    anthropic_api_key: str | None = None

    # AI models
    embedding_model: str = "voyage-code-4"
    # Roughly how many tokens to send per embedding request. Keep it under your
    # Voyage tokens-per-minute limit (about 10,000 without a payment method).
    embedding_batch_tokens: int = 8_000
    # Whose models write answers, guides and wikis first: groq, gemini or claude. The free ones
    # with a key back each other up. See app/providers.py for the models and their order.
    llm_provider: str = ""
    # The first model to try and its effort (how hard it thinks). Empty means the default.
    llm_model: str = ""
    llm_effort: str = ""
    # Write a repository's wiki as soon as it is indexed (needs a model key).
    wiki_auto: bool = True

    # Repository limits
    max_repo_files: int = 5_000
    max_file_bytes: int = 200_000
    max_total_bytes: int = 30_000_000
    max_download_seconds: int = 120  # a snapshot still arriving then is indexed in part

    # Per-user limits
    max_repos_per_user: int = 10
    max_questions_per_day: int = 50
    session_days: int = 14

    # .env mein `KEY=` khaali chhod do toh use "key nahi hai" maana jaaye, warna app bina key ke
    # provider ko call kar deta. Paste karte waqt aas-paas aaye space bhi hataata hai: .env unhe
    # maaf kar deta hai, par Vercel nahi, aur ek space se bhi provider key ko pehchaanta nahi.
    @field_validator(
        "github_token",
        "github_client_id",
        "github_client_secret",
        "google_client_id",
        "google_client_secret",
        "voyage_api_key",
        "gemini_api_key",
        "groq_api_key",
        "anthropic_api_key",
        mode="before",
    )
    @classmethod
    def clean_key(cls, value: str | None) -> str | None:
        """Drop spaces around a key, and treat KEY= (an empty value) as a missing key."""
        return (value or "").strip() or None

    # LLM_PROVIDER ki value check karta hai (gemini, groq, claude ya khaali). Typo ho toh app start
    # hote hi saaf error deta hai, baad mein koi ajeeb bug nahi.
    @field_validator("llm_provider")
    @classmethod
    def known_provider(cls, value: str) -> str:
        value = value.strip().lower()
        if value not in ("", "gemini", "groq", "claude"):
            raise ValueError("LLM_PROVIDER must be gemini, groq, claude or empty")
        return value

    # Neon jaise hosts `postgres://...` URL dete hain, par SQLAlchemy ko driver ka naam
    # chahiye. Yeh URL ko `postgresql+psycopg://...` mein badal deta hai.
    @field_validator("database_url")
    @classmethod
    def use_psycopg_driver(cls, url: str) -> str:
        """Hosted providers give URLs like postgres://...; SQLAlchemy needs the driver name."""
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix) :]
        return url

    # FRONTEND_ORIGINS ki comma waali string ko list mein todta hai. CORS middleware isi list se
    # decide karta hai ki kaunsi website browser se API call kar sakti hai.
    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.frontend_origins.split(",") if o.strip()]


# Settings sirf ek baar banti hain (lru_cache), phir har jagah wahi object milta hai. Har baar .env
# dobara padhne ki zarurat nahi padti.
@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
