"""Allow a step to be closed by the manager moving the lot on the board.

Revision ID: 0002
"""
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if op.get_bind().dialect.name == "sqlite":
        return
    op.execute("ALTER TABLE steps DROP CONSTRAINT steps_result_check")
    op.execute("ALTER TABLE steps ADD CONSTRAINT steps_result_check CHECK (result IN ('done', 'pass', 'fail', 'moved'))")


def downgrade() -> None:
    if op.get_bind().dialect.name == "sqlite":
        return
    op.execute("ALTER TABLE steps DROP CONSTRAINT steps_result_check")
    op.execute("ALTER TABLE steps ADD CONSTRAINT steps_result_check CHECK (result IN ('done', 'pass', 'fail'))")
