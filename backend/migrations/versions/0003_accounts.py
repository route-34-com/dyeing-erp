"""Real accounts on people (JWT sign-in revoked by session_version), invite/reset links and the audit log.

Revision ID: 0003
"""
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def statements(lite: bool) -> list[str]:
    """Return the DDL for this database."""
    pk = "INTEGER PRIMARY KEY AUTOINCREMENT" if lite else "serial PRIMARY KEY"
    ts = "TEXT" if lite else "timestamptz"
    now = "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))" if lite else "now()"
    return [
        "ALTER TABLE people ADD COLUMN email TEXT",
        "ALTER TABLE people ADD COLUMN username TEXT",
        "ALTER TABLE people ADD COLUMN password_hash TEXT NOT NULL DEFAULT '!'",
        "ALTER TABLE people ADD COLUMN status TEXT NOT NULL DEFAULT 'active' "
        "CHECK (status IN ('invited', 'active', 'disabled'))",
        f"ALTER TABLE people ADD COLUMN created_at {ts}",
        f"ALTER TABLE people ADD COLUMN last_login_at {ts}",
        "ALTER TABLE people ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0",
        f"UPDATE people SET created_at = {now}",
        "CREATE UNIQUE INDEX people_email ON people (lower(email))",
        "CREATE UNIQUE INDEX people_username ON people (lower(username))",
        f"""CREATE TABLE auth_tokens (
            id {pk},
            person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
            kind TEXT NOT NULL CHECK (kind IN ('invite', 'reset')),
            token_hash TEXT NOT NULL UNIQUE,
            created_at {ts} NOT NULL DEFAULT {now},
            expires_at {ts} NOT NULL,
            used_at {ts},
            created_by INTEGER REFERENCES people(id) ON DELETE SET NULL
        )""",
        f"""CREATE TABLE audit_log (
            id {pk},
            at {ts} NOT NULL DEFAULT {now},
            person_id INTEGER REFERENCES people(id) ON DELETE SET NULL,
            person_name TEXT NOT NULL DEFAULT '',
            action TEXT NOT NULL,
            entity TEXT,
            entity_id INTEGER,
            label TEXT NOT NULL DEFAULT '',
            details TEXT NOT NULL DEFAULT '{{}}',
            ip TEXT NOT NULL DEFAULT ''
        )""",
        "CREATE INDEX audit_log_at ON audit_log (at, id)",
        "CREATE INDEX audit_log_action ON audit_log (action)",
        "CREATE INDEX audit_log_entity ON audit_log (entity, entity_id)",
    ]


def upgrade() -> None:
    for statement in statements(op.get_bind().dialect.name == "sqlite"):
        op.execute(statement)


def downgrade() -> None:
    for table in ("audit_log", "auth_tokens"):
        op.execute(f"DROP TABLE {table}")
    op.execute("DROP INDEX people_email")
    op.execute("DROP INDEX people_username")
    for column in ("session_version", "last_login_at", "created_at", "status", "password_hash", "username", "email"):
        op.execute(f"ALTER TABLE people DROP COLUMN {column}")
