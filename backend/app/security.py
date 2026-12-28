"""Password hashing and session tokens.

- Passwords are hashed with Argon2 (a deliberately slow, memory-hard hash), so a
  leaked database doesn't reveal them.
- Signing in creates a random token. The client keeps the token; we store only
  its SHA-256 hash, so a leaked database can't be used to impersonate anyone.
- An AI app connects with a key of its own, stored the same way. It opens only the
  MCP server, never the rest of the API.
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

# OWASP's recommended minimum for Argon2id. The library's defaults use 64 MB and four threads
# per sign-in, which a small server (512 MB) can't give to several people at once. The settings
# are stored inside each hash, so passwords hashed with other settings keep working.
_hasher = PasswordHasher(time_cost=2, memory_cost=19 * 1024, parallelism=1)

# Used when an email isn't registered, so a failed sign-in takes the same time
# either way and doesn't reveal which emails have accounts.
_DUMMY_HASH = _hasher.hash("not-a-real-password")


# Password ko Argon2 se hash karta hai. DB mein asli password kabhi save nahi hota, sirf yeh hash,
# toh DB leak hone par bhi password nahi milte.
def hash_password(password: str) -> str:
    return _hasher.hash(password)


# Sign in pe password check karta hai. Email na mile tab bhi dummy hash se utna hi time lagata hai,
# taaki koi time naap ke pata na laga sake ki email registered hai ya nahi.
def verify_password(password_hash: str | None, password: str) -> bool:
    """Check a password. With no hash (unknown email) we still do the work, then fail."""
    try:
        matches = _hasher.verify(password_hash or _DUMMY_HASH, password)
    except (VerificationError, InvalidHashError):
        return False
    return matches and password_hash is not None


# Session token ka SHA-256 hash banata hai. DB mein token ki jagah yeh hash rakhte hain, toh DB leak
# hone par bhi koi kisi ke naam se login nahi kar sakta.
def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


# Login ke baad ek random token banata hai, uska hash expiry date ke saath DB mein save karta hai,
# aur asli token client ko lauta deta hai.
def create_session(db: Session, user: User) -> str:
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(UTC) + timedelta(days=settings.session_days)
    db.add(AuthSession(user_id=user.id, token_hash=_hash_token(token), expires_at=expires_at))
    db.commit()
    return token


# Logout pe us token ka session DB se mita deta hai, taaki woh token dobara kaam na kare.
def delete_session(db: Session, token: str) -> None:
    db.execute(delete(AuthSession).where(AuthSession.token_hash == _hash_token(token)))
    db.commit()


# Token se user dhoondhta hai: hash match hona chahiye aur session expire nahi hona chahiye.
# get_current_user har protected request pe isi ko call karta hai.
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


# AI app (MCP) ke liye naya key banata hai aur sirf uska hash save karta hai. Har account ka ek hi
# key hota hai, isliye naya bante hi purana band; asli key bas isi baar milta hai.
def create_mcp_key(db: Session, user: User) -> str:
    """Give the user a new key for AI apps. It replaces the previous one."""
    key = f"gitlas_{secrets.token_urlsafe(32)}"
    user.mcp_key_hash = _hash_token(key)
    user.mcp_key_created_at = datetime.now(UTC)
    user.mcp_key_used_at = None
    db.commit()
    return key


# Key hata deta hai, taaki us key se juda har AI app turant disconnect ho jaaye.
def delete_mcp_key(db: Session, user: User) -> None:
    user.mcp_key_hash = user.mcp_key_created_at = user.mcp_key_used_at = None
    db.commit()


# Key se user dhoondhta hai aur "last used" likhta hai, jisse panel dikha sake ki connection chal
# raha hai. Minute mein ek hi baar likhta hai, warna har tool call pe DB write hota.
def user_id_for_mcp_key(db: Session, key: str) -> int | None:
    """The user a key belongs to, or None. Notes the use, at most once a minute."""
    user = db.scalar(select(User).where(User.mcp_key_hash == _hash_token(key)))
    if user is None:
        return None
    now = datetime.now(UTC)
    if user.mcp_key_used_at is None or now - user.mcp_key_used_at > timedelta(minutes=1):
        user.mcp_key_used_at = now
        db.commit()
    return user.id
