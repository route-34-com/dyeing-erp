"""Vercel serverless entry: the FastAPI app, without the built screens (Vercel serves those)."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
if os.environ.get("DATABASE_URL_UNPOOLED"):
    os.environ["DATABASE_URL"] = os.environ["DATABASE_URL_UNPOOLED"]
if not os.environ.get("DATABASE_URL"):
    os.environ.setdefault("SQLITE_PATH", "/tmp/dyeing_erp.db")
os.environ.setdefault("DB_POOL_SIZE", "1")
os.environ.setdefault("TRUST_PROXY", "true")

from app.core.database import get_engine  # noqa: E402
from app.db.migrate import prepare  # noqa: E402
from app.factory import create_app  # noqa: E402

if get_engine().dialect.name == "sqlite":
    prepare(get_engine())

app = create_app(migrate_on_start=False)
