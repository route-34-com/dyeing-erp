from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BACKEND_DIR.parent


class Settings(BaseSettings):
    """Runtime settings read from environment variables and backend/.env."""

    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    port: int = 4700
    database_url: str = "postgresql://localhost/dyeing_erp"
    db_schema: str = "dye"
    data_dir: Path = ROOT_DIR / "data"
    cookie_secure: bool = False
    db_pool_size: int = 5
    trust_proxy: bool = False

    @property
    def db_url(self) -> str:
        """Return the Postgres address for the psycopg driver."""
        url = self.database_url.strip()
        for prefix in ("postgresql+psycopg://", "postgresql://", "postgres://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix):]
        raise RuntimeError("DATABASE_URL must start with postgresql://")

    @property
    def frontend_dist(self) -> Path:
        """Return the folder with the built React app."""
        return ROOT_DIR / "frontend" / "dist"

    @property
    def backup_dir(self) -> Path:
        """Return the folder holding daily backups."""
        return self.data_dir / "backups"


@lru_cache
def get_settings() -> Settings:
    """Return the process-wide settings."""
    return Settings()
