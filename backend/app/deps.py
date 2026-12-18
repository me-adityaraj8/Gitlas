"""Reusable FastAPI dependencies (the equivalent of Express middleware that adds
things to `req`). Endpoints declare what they need as typed parameters, e.g.

    def list_repositories(db: DbSession, user: CurrentUser): ...
"""

from typing import Annotated

from fastapi import Depends
from sqlalchemy.orm import Session

from app.db import get_db

DbSession = Annotated[Session, Depends(get_db)]
