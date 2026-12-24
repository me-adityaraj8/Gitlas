"""add snapshots

Revision ID: 5b1e9c3d7f24
Revises: c4a7d15e90b2
Create Date: 2026-12-25 22:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "5b1e9c3d7f24"
down_revision: str | Sequence[str] | None = "c4a7d15e90b2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


# Nauvi migration: Time travel ke liye `snapshots` table, har row repo ke ek purane version ka
# import graph. Baaki tables ko chhuti nahi, isliye deploy ke beech purana version bhi chalta rehta
# hai.
def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "snapshots",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("repository_id", sa.Integer(), nullable=False),
        sa.Column("label", sa.String(length=60), nullable=False),
        sa.Column("ref", sa.String(length=60), nullable=False),
        sa.Column("date", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("imports", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["repository_id"], ["repositories.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("repository_id", "label", name="uq_snapshots_repo_label"),
    )
    op.create_index("ix_snapshots_repository_id", "snapshots", ["repository_id"])


# Table hata deta hai. Snapshots GitHub se dobara ban sakte hain, isliye kuch khota nahi.
def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("ix_snapshots_repository_id", table_name="snapshots")
    op.drop_table("snapshots")
