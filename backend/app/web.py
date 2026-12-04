from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.core.config import get_settings


def install_frontend(app: FastAPI) -> None:
    """Serve the built React app, sending every non-API path to its index page."""
    dist = get_settings().frontend_dist
    if not (dist / "index.html").exists():
        return
    app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            return JSONResponse({"error": "Not found"}, status_code=404)
        target = (dist / path).resolve()
        if path and target.is_file() and Path(dist.resolve()) in target.parents:
            return FileResponse(target)
        return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})
