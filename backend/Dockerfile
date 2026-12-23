# The API as a container image, to run it anywhere Docker does. The live site doesn't
# use it: Vercel runs the API as a function (see vercel.json).
FROM python:3.14-slim

# uv installs exactly the versions pinned in uv.lock.
COPY --from=ghcr.io/astral-sh/uv:0.14.0 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy

WORKDIR /app

# Install dependencies before copying the code, so code changes reuse this layer.
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project

COPY . .
RUN uv sync --locked --no-dev

ENV PATH="/app/.venv/bin:$PATH"

# Run as an unprivileged user.
RUN useradd --create-home app
USER app

# On start: bring the database schema up to date, then serve. The host sets PORT.
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
