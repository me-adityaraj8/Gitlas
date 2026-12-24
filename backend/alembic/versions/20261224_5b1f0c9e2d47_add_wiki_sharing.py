"""add wiki sharing

Revision ID: 5b1f0c9e2d47
Revises: c41e8a5d7b62
Create Date: 2026-12-24 12:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "5b1f0c9e2d47"
down_revision: str | Sequence[str] | None = "c41e8a5d7b62"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


# Chhathi migration: wikis mein `shared` jodta hai. Default false hai, isliye pehle se bani wikis bhi
# private ho jaati hain jab tak unka owner share na kare.
def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "wikis", sa.Column("shared", sa.Boolean(), server_default=sa.false(), nullable=False)
    )


# `shared` hata ke purana schema wapas laata hai.
def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("wikis", "shared")
