"""add mcp key

Revision ID: 9e4c2a7b6d15
Revises: 5b1e9c3d7f24
Create Date: 2026-12-28

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "9e4c2a7b6d15"
down_revision: str | Sequence[str] | None = "5b1e9c3d7f24"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


# Nauvi migration: users mein AI app wale key ka hash aur uski tareekhein jodti hai. Purane users ke
# liye teeno khaali rehte hain, jab tak woh khud key na banayein.
def upgrade() -> None:
    op.add_column("users", sa.Column("mcp_key_hash", sa.String(length=64), nullable=True))
    op.add_column(
        "users", sa.Column("mcp_key_created_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("users", sa.Column("mcp_key_used_at", sa.DateTime(timezone=True), nullable=True))
    op.create_unique_constraint(op.f("uq_users_mcp_key_hash"), "users", ["mcp_key_hash"])


# Migration wapas leta hai: teeno columns hata deta hai, yaani saare AI apps disconnect.
def downgrade() -> None:
    op.drop_constraint(op.f("uq_users_mcp_key_hash"), "users", type_="unique")
    op.drop_column("users", "mcp_key_used_at")
    op.drop_column("users", "mcp_key_created_at")
    op.drop_column("users", "mcp_key_hash")
