"""Reusable FastAPI dependencies (the equivalent of Express middleware that adds
things to `req`). Endpoints declare what they need as typed parameters, e.g.

    def list_repositories(db: DbSession, user: CurrentUser): ...
"""

from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import User
from app.security import user_for_token

DbSession = Annotated[Session, Depends(get_db)]

# Reads "Authorization: Bearer <token>". auto_error=False lets us return our own message.
_bearer = HTTPBearer(auto_error=False)
BearerToken = Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]


# Express ke auth middleware jaisa: Authorization header se token padhke user dhoondhta hai. Token
# na ho ya expire ho gaya ho toh 401 bhejta hai, isliye protected routes ko user hamesha milta hai.
def get_current_user(db: DbSession, credentials: BearerToken) -> User:
    if credentials is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Sign in to continue.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user = user_for_token(db, credentials.credentials)
    if user is None:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "Your session has expired. Sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
