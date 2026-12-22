"""add google sign-in

Revision ID: c41e8a5d7b62
Revises: 7d2f4b9c1a30
Create Date: 2026-12-22 21:30:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c41e8a5d7b62"
down_revision: str | Sequence[str] | None = "7d2f4b9c1a30"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


# Paanchvi migration: users mein `google_id` jodta hai. Google ki id number jaisi dikhti hai par
# text hoti hai, isliye String.
def upgrade() -> None:
    """Upgrade schema."""
    op.add_column("users", sa.Column("google_id", sa.String(length=255), nullable=True))
    op.create_unique_constraint("uq_users_google_id", "users", ["google_id"])


# `google_id` hata ke purana schema wapas laata hai.
def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint("uq_users_google_id", "users", type_="unique")
    op.drop_column("users", "google_id")
