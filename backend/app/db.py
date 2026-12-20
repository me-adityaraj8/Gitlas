"""Database engine, session factory and the declarative base for all models."""

from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import settings

# pool_pre_ping checks a connection before using it, so a database restart
# doesn't surface as a broken-connection error on the next request.
engine = create_engine(settings.database_url, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


# Har request ke liye ek naya DB session deta hai aur request khatam hote hi use band kar deta hai.
# Routes ise Depends se lete hain, isliye koi connection khula nahi chhootta.
def get_db() -> Iterator[Session]:
    """FastAPI dependency: one session per request, always closed afterwards."""
    with SessionLocal() as db:
        yield db
