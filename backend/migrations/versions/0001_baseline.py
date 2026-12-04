"""People, stages, lots and the steps each lot takes through the stages.

Revision ID: 0001
"""
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

SQL = """
CREATE TABLE people (
    id serial PRIMARY KEY,
    name text NOT NULL,
    role text NOT NULL CHECK (role IN ('stores', 'lab', 'dyeing', 'finishing', 'qc', 'dispatch', 'manager')),
    active boolean NOT NULL DEFAULT true
);

-- The stages a lot passes through, in order. Each stage belongs to one role and has a target time.
CREATE TABLE stages (
    key text PRIMARY KEY,
    name text NOT NULL,
    role text NOT NULL,
    position int NOT NULL UNIQUE,
    target_hours numeric(6, 2) NOT NULL CHECK (target_hours > 0)
);

CREATE TABLE lots (
    id serial PRIMARY KEY,
    lot_no text NOT NULL UNIQUE,
    party text NOT NULL,
    fabric text NOT NULL,
    colour text NOT NULL,
    grey_kg numeric(10, 2) NOT NULL CHECK (grey_kg > 0),
    rolls int,
    due_date date,
    stage text REFERENCES stages(key),          -- NULL once dispatched
    redyes int NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    closed_at timestamptz
);

-- One row each time a lot reaches a stage. entered_at = arrived in the to-do list,
-- started_at = the person pressed Start, finished_at = pressed Done.
CREATE TABLE steps (
    id serial PRIMARY KEY,
    lot_id int NOT NULL REFERENCES lots(id) ON DELETE CASCADE,
    stage text NOT NULL REFERENCES stages(key),
    entered_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz,
    started_by int REFERENCES people(id),
    finished_at timestamptz,
    finished_by int REFERENCES people(id),
    result text CHECK (result IN ('done', 'pass', 'fail')),
    data jsonb NOT NULL DEFAULT '{}'::jsonb,
    note text NOT NULL DEFAULT ''
);
CREATE INDEX steps_lot ON steps (lot_id, entered_at);
CREATE UNIQUE INDEX steps_one_open ON steps (lot_id) WHERE finished_at IS NULL;

INSERT INTO stages (key, name, role, position, target_hours) VALUES
    ('inward',    'Grey inward',        'stores',    1, 2),
    ('lab',       'Lab · shade recipe', 'lab',       2, 6),
    ('dyeing',    'Dyeing',             'dyeing',    3, 10),
    ('finishing', 'Finishing',          'finishing', 4, 6),
    ('qc',        'Quality check',      'qc',        5, 3),
    ('dispatch',  'Packing & dispatch', 'dispatch',  6, 4);
"""


LITE_NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))"

LITE_SQL = [
    """CREATE TABLE people (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('stores', 'lab', 'dyeing', 'finishing', 'qc', 'dispatch', 'manager')),
    active INTEGER NOT NULL DEFAULT 1
)""",
    """CREATE TABLE stages (
    key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    position INTEGER NOT NULL UNIQUE,
    target_hours NUMERIC NOT NULL CHECK (target_hours > 0)
)""",
    f"""CREATE TABLE lots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lot_no TEXT NOT NULL UNIQUE,
    party TEXT NOT NULL,
    fabric TEXT NOT NULL,
    colour TEXT NOT NULL,
    grey_kg NUMERIC NOT NULL CHECK (grey_kg > 0),
    rolls INTEGER,
    due_date TEXT,
    stage TEXT REFERENCES stages(key),
    redyes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT {LITE_NOW},
    closed_at TEXT
)""",
    f"""CREATE TABLE steps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lot_id INTEGER NOT NULL REFERENCES lots(id) ON DELETE CASCADE,
    stage TEXT NOT NULL REFERENCES stages(key),
    entered_at TEXT NOT NULL DEFAULT {LITE_NOW},
    started_at TEXT,
    started_by INTEGER REFERENCES people(id),
    finished_at TEXT,
    finished_by INTEGER REFERENCES people(id),
    result TEXT CHECK (result IN ('done', 'pass', 'fail', 'moved')),
    data TEXT NOT NULL DEFAULT '{{}}',
    note TEXT NOT NULL DEFAULT ''
)""",
    "CREATE INDEX steps_lot ON steps (lot_id, entered_at)",
    "CREATE UNIQUE INDEX steps_one_open ON steps (lot_id) WHERE finished_at IS NULL",
    SQL[SQL.index("INSERT INTO stages"):].strip().rstrip(";"),
]


def upgrade() -> None:
    if op.get_bind().dialect.name == "sqlite":
        for statement in LITE_SQL:
            op.execute(statement)
        return
    op.execute(SQL)


def downgrade() -> None:
    if op.get_bind().dialect.name == "sqlite":
        for table in ("steps", "lots", "stages", "people"):
            op.execute(f"DROP TABLE {table}")
        return
    op.execute("DROP TABLE steps, lots, stages, people")
