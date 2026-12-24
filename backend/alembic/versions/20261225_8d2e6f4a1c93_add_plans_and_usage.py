"""add plans and usage

Revision ID: 8d2e6f4a1c93
Revises: 5b1f0c9e2d47
Create Date: 2026-12-25 12:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "8d2e6f4a1c93"
down_revision: str | Sequence[str] | None = "5b1f0c9e2d47"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


# Saatvi migration: users mein plan (sab "free" se shuru) aur early-access ki tareekh, aur `usage`
# table jisme model ka har kaam ek row hai. Purane sawaal aur wikis gine nahi jaate: sabka hisaab
# zero se shuru hota hai.
def upgrade() -> None:
    """Upgrade schema."""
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


# usage table aur dono columns hata ke purana schema wapas laata hai.
def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("usage")
    op.drop_column("users", "early_access_at")
    op.drop_column("users", "plan")
