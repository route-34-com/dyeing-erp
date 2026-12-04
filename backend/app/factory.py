from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api import auth, auth_links, routes, settings, users
from app.core.database import get_engine
from app.core.errors import install_error_handlers
from app.db.migrate import migrate
from app.web import install_frontend


@asynccontextmanager
async def lifespan(_: FastAPI):
    migrate(get_engine())
    yield


def create_app(migrate_on_start: bool = True) -> FastAPI:
    app = FastAPI(title="Dyeing ERP", lifespan=lifespan if migrate_on_start else None,
                  docs_url=None, redoc_url=None, openapi_url=None)
    install_error_handlers(app)
    app.include_router(auth.router)
    app.include_router(auth_links.router)
    app.include_router(users.router)
    app.include_router(settings.router)
    app.include_router(routes.router)
    app.add_api_route("/api/health", lambda: {"ok": True}, methods=["GET"])
    install_frontend(app)
    return app
