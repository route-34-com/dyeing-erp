"""Vercel serverless entry: the FastAPI app, without the built screens (Vercel serves those)."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
if os.environ.get("DATABASE_URL_UNPOOLED"):
    os.environ["DATABASE_URL"] = os.environ["DATABASE_URL_UNPOOLED"]
os.environ.setdefault("DB_POOL_SIZE", "1")

from app.factory import create_app  # noqa: E402

app = create_app(migrate_on_start=False)
