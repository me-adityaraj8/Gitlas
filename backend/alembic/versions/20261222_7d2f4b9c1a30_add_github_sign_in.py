"""add github sign-in

Revision ID: 7d2f4b9c1a30
Revises: 59eb1b1409ef
Create Date: 2026-12-22 20:10:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "7d2f4b9c1a30"
down_revision: str | Sequence[str] | None = "59eb1b1409ef"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


# Chauthi migration: users mein `github_id` jodta hai aur password ko optional banata hai, kyunki
# GitHub se sign in karne wale user ka koi password nahi hota.
def upgrade() -> None:
    """Upgrade schema."""
    op.add_column("users", sa.Column("github_id", sa.BigInteger(), nullable=True))
    op.create_unique_constraint("uq_users_github_id", "users", ["github_id"])
    op.alter_column("users", "password_hash", existing_type=sa.String(length=255), nullable=True)


# Wapas purana schema. Agar koi GitHub wala account ho toh yeh jaan boojh ke fail hota hai: bina
# password ke account ko chupchaap mitana ya nakli password dena galat hoga.
def downgrade() -> None:
    """Downgrade schema. Fails, changing nothing, while accounts without a password exist."""
    op.alter_column("users", "password_hash", existing_type=sa.String(length=255), nullable=False)
    op.drop_constraint("uq_users_github_id", "users", type_="unique")
    op.drop_column("users", "github_id")
