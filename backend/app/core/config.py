from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BACKEND_DIR.parent


class Settings(BaseSettings):
    """Runtime settings read from environment variables and backend/.env."""

    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    port: int = 4700
    database_url: str = ""
    sqlite_path: Path | None = None
    jwt_secret: str = ""
    auth_required: bool = False
    admin_email: str = ""
    admin_password: str = ""
    admin_name: str = "Route34"
    app_url: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_tls: str = "starttls"
    db_schema: str = "dye"
    data_dir: Path = ROOT_DIR / "data"
    cookie_secure: bool = False
    db_pool_size: int = 5
    trust_proxy: bool = False

    @property
    def db_url(self) -> str:
        """Return the SQLAlchemy address: Postgres when DATABASE_URL is set, else the mock SQLite file."""
        url = self.database_url.strip()
        if not url:
            return f"sqlite:///{self.working_db.as_posix()}"
        if url.startswith("sqlite:///"):
            return url
        for prefix in ("postgresql+psycopg://", "postgresql://", "postgres://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix):]
        raise RuntimeError("DATABASE_URL must start with postgresql:// or sqlite:///")

    @property
    def mock_db(self) -> Path:
        """Return the committed SQLite file with the example lots (never written by the app)."""
        return self.data_dir / "mock.db"

    @property
    def working_db(self) -> Path:
        """Return the SQLite file the app works in when no DATABASE_URL is set."""
        return self.sqlite_path or self.data_dir / "dev.db"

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
