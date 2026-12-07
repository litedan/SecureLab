import logging

from flask import jsonify
from werkzeug.exceptions import HTTPException

from .services.sandbox import SandboxError, SandboxNotRunning, SandboxUnavailable

logger = logging.getLogger(__name__)


def register_error_handlers(app) -> None:
    @app.errorhandler(SandboxNotRunning)
    def handle_sandbox_not_running(error: SandboxNotRunning):
        return (
            jsonify(message=str(error), code="sandbox_not_running"),
            409,
        )

    @app.errorhandler(SandboxUnavailable)
    def handle_sandbox_unavailable(error: SandboxUnavailable):
        return (
            jsonify(message=str(error), code="sandbox_unavailable"),
            503,
        )

    @app.errorhandler(SandboxError)
    def handle_sandbox_error(error: SandboxError):  # pragma: no cover
        logger.exception("Sandbox error: %s", error)
        return (
            jsonify(message=str(error), code="sandbox_error"),
            500,
        )

    @app.errorhandler(HTTPException)
    def handle_http_exception(error: HTTPException):
        return (
            jsonify(
                message=error.description or "Ошибка запроса",
                code=(error.name or "http_error").lower().replace(" ", "_"),
            ),
            error.code or 500,
        )

    @app.errorhandler(Exception)
    def handle_unexpected_exception(error: Exception):  # pragma: no cover
        logger.exception("Unhandled exception: %s", error)
        return (
            jsonify(message="Внутренняя ошибка сервера", code="internal_error"),
            500,
        )
