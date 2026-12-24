"""drop plans and usage

Revision ID: c4a7d15e90b2
Revises: 8d2e6f4a1c93
Create Date: 2026-12-25 18:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c4a7d15e90b2"
down_revision: str | Sequence[str] | None = "8d2e6f4a1c93"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


# Aathvi migration: Gitlas sabke liye free hai, isliye pichhli migration ka `usage` table aur users
# ke plan wale dono columns hata deti hai. Inka data wapas nahi aata.
def upgrade() -> None:
    """Upgrade schema."""
    op.drop_table("usage")
    op.drop_column("users", "early_access_at")
    op.drop_column("users", "plan")


# Table aur columns khaali wapas banata hai: sab "free" plan pe, istemaal zero se.
def downgrade() -> None:
    """Downgrade schema."""
    op.add_column(
        "users", sa.Column("plan", sa.String(length=20), server_default="free", nullable=False)
    )
    op.add_column("users", sa.Column("early_access_at", sa.DateTime(timezone=True)))
    op.create_table(
        "usage",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(length=20), nullable=False),
        sa.Column("credits", sa.Integer(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_usage_user_id_created_at", "usage", ["user_id", "created_at"])
