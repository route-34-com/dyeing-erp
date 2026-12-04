from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError


class HttpError(Exception):
    """Error whose message is shown to the user as sent."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


UNIQUE_MESSAGES = {"lots_lot_no_key": "That lot number is already used"}


def integrity_message(error) -> str:
    """Translate a Postgres constraint error into a plain message."""
    state = getattr(error, "sqlstate", None)
    constraint = getattr(getattr(error, "diag", None), "constraint_name", None)
    if state == "23505":
        return UNIQUE_MESSAGES.get(constraint, "That already exists")
    if state == "23503":
        return "This record is used by other entries and cannot be removed"
    if state == "23514":
        return "Some values are not allowed. Please check the form."
    return str(error).splitlines()[0]


def install_error_handlers(app: FastAPI) -> None:
    """Answer every handled error with {"error": message}."""

    @app.exception_handler(HttpError)
    async def http_error(request: Request, exc: HttpError) -> JSONResponse:
        if exc.status == 403 or (exc.status == 401 and request.method not in ("GET", "HEAD", "OPTIONS")):
            from app.services.audit import record_denied
            record_denied(request, exc.message)
        return JSONResponse({"error": exc.message}, status_code=exc.status)

    @app.exception_handler(IntegrityError)
    async def integrity_error(_: Request, exc: IntegrityError) -> JSONResponse:
        return JSONResponse({"error": integrity_message(exc.orig)}, status_code=400)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, __: RequestValidationError) -> JSONResponse:
        return JSONResponse({"error": "Invalid request"}, status_code=400)
