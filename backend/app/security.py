"""Password hashing and session tokens.

- Passwords are hashed with Argon2 (a deliberately slow, memory-hard hash), so a
  leaked database doesn't reveal them.
- Signing in creates a random token. The client keeps the token; we store only
  its SHA-256 hash, so a leaked database can't be used to impersonate anyone.
"""

import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import AuthSession, User

_hasher = PasswordHasher()

# Used when an email isn't registered, so a failed sign-in takes the same time
# either way and doesn't reveal which emails have accounts.
_DUMMY_HASH = _hasher.hash("not-a-real-password")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    """Check a password. With no hash (unknown email) we still do the work, then fail."""
    try:
        matches = _hasher.verify(password_hash or _DUMMY_HASH, password)
    except (VerificationError, InvalidHashError):
        return False
    return matches and password_hash is not None


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def create_session(db: Session, user: User) -> str:
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(UTC) + timedelta(days=settings.session_days)
    db.add(AuthSession(user_id=user.id, token_hash=_hash_token(token), expires_at=expires_at))
    db.commit()
    return token


def delete_session(db: Session, token: str) -> None:
    db.execute(delete(AuthSession).where(AuthSession.token_hash == _hash_token(token)))
    db.commit()


def user_for_token(db: Session, token: str) -> User | None:
    """The user a token belongs to, or None if the token is unknown or expired."""
    row = db.execute(
        select(User, AuthSession.expires_at)
        .join(AuthSession, AuthSession.user_id == User.id)
        .where(AuthSession.token_hash == _hash_token(token))
    ).first()
    if row is None or row.expires_at <= datetime.now(UTC):
        return None
    return row.User
