from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api import audit, auth, auth_links, dashboard, records, routes, settings, users
from app.core.database import get_engine
from app.core.errors import install_error_handlers
from app.db.migrate import prepare
from app.web import install_frontend


@asynccontextmanager
async def lifespan(_: FastAPI):
    prepare(get_engine())
    yield


def create_app(migrate_on_start: bool = True) -> FastAPI:
    app = FastAPI(title="Dyeing ERP", lifespan=lifespan if migrate_on_start else None,
                  docs_url=None, redoc_url=None, openapi_url=None)
    install_error_handlers(app)
    app.include_router(auth.router)
    app.include_router(auth_links.router)
    app.include_router(users.router)
    app.include_router(settings.router)
    app.include_router(audit.router)
    app.include_router(dashboard.router)
    app.include_router(routes.router)
    app.include_router(records.router)
    app.add_api_route("/api/health", lambda: {"ok": True}, methods=["GET"])
    install_frontend(app)
    return app
