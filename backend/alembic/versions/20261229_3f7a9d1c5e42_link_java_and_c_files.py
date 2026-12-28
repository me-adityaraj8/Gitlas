"""link java and c files

Revision ID: 3f7a9d1c5e42
Revises: 9e4c2a7b6d15
Create Date: 2026-12-29

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

from app.code_graph import PathIndex, extract_imports

revision: str = "3f7a9d1c5e42"
down_revision: str | Sequence[str] | None = "9e4c2a7b6d15"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

LANGUAGES = ("java", "c", "cpp")
BATCH = 300  # files read and written at a time: the database may be far away

files = sa.table(
    "files",
    sa.column("id", sa.Integer),
    sa.column("repository_id", sa.Integer),
    sa.column("path", sa.String),
    sa.column("language", sa.String),
    sa.column("content", sa.String),
    sa.column("imports", JSONB),
    sa.column("packages", JSONB),
)
snapshots = sa.table(
    "snapshots", sa.column("repository_id", sa.Integer), sa.column("status", sa.String)
)


# Dasvi migration: pehle se index hue repos ki Java aur C files ke links banati hai, unke saved text
# se, taaki kisi ko dobara index na karna pade. Unke purane versions mein yeh files thi hi nahi,
# isliye unhe "failed" karte hain; Time travel page pe "Try again" unhe dobara padh leta hai.
def upgrade() -> None:
    db = op.get_bind()
    mine = files.c.language.in_(LANGUAGES)
    for repository_id in db.scalars(sa.select(files.c.repository_id).where(mine).distinct()).all():
        here = files.c.repository_id == repository_id
        index = PathIndex(set(db.scalars(sa.select(files.c.path).where(here))))
        ids = db.scalars(sa.select(files.c.id).where(here, mine)).all()
        for start in range(0, len(ids), BATCH):
            batch = files.c.id.in_(ids[start : start + BATCH])
            found = {
                file.id: extract_imports(file.path, file.content, file.language, index)
                for file in db.execute(sa.select(files).where(batch))
            }
            db.execute(
                sa.update(files)
                .where(files.c.id == sa.bindparam("file"))
                .values(imports=sa.bindparam("internal"), packages=sa.bindparam("external")),
                [
                    {"file": id, "internal": imports.internal, "external": imports.packages}
                    for id, imports in found.items()
                ],
            )
        db.execute(
            sa.update(snapshots)
            .where(snapshots.c.repository_id == repository_id)
            .values(status="failed")
        )


# Wapas lene ko kuch nahi: purana code in links ko dekhta hi nahi.
def downgrade() -> None:
    pass
