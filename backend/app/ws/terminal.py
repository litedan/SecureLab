"""WebSocket-терминал: браузер (xterm.js) <-> Docker exec (bash)."""

import json
import logging
import socket
import threading

from docker.utils.socket import read as docker_socket_read
from flask import current_app, request
from flask_jwt_extended import decode_token

from ..extensions import db
from ..models import TokenBlocklist, User
from ..services import sandbox as sandbox_service
from ..services import sessions

logger = logging.getLogger(__name__)

# Управляющие кадры от xterm.js начинаются с NUL: обычный ввод пользователя
# такой префикс не содержит, поэтому resize-сообщения не попадают в PTY.
RESIZE_PREFIX = "\x00"
DEFAULT_COLS = 80
DEFAULT_ROWS = 24


def _parse_dimension(value, default: int, limit: int) -> int:
    try:
        number = int(value)
    except (TypeError, ValueError):
        return default
    if not 1 <= number <= limit:
        return default
    return number


def _parse_resize(message: str) -> tuple[int, int] | None:
    if not message.startswith(RESIZE_PREFIX):
        return None
    try:
        payload = json.loads(message[len(RESIZE_PREFIX) :])
    except ValueError:
        return None
    if not isinstance(payload, dict) or payload.get("type") != "resize":
        return None
    cols = _parse_dimension(payload.get("cols"), 0, 500)
    rows = _parse_dimension(payload.get("rows"), 0, 200)
    if not cols or not rows:
        return None
    return cols, rows


def _touch(user_id: int, *, throttle: bool = False) -> None:
    """Отмечает активность, не роняя WebSocket при ошибке БД."""
    try:
        sessions.touch(user_id, throttle=throttle)
    except Exception:  # pragma: no cover - защита долгоживущего соединения
        logger.exception("Не удалось обновить активность песочницы пользователя %s", user_id)
        db.session.rollback()


def _close_stream(stream) -> None:
    raw = getattr(stream, "_sock", stream)
    try:
        if hasattr(raw, "shutdown"):
            raw.shutdown(socket.SHUT_RDWR)
    except OSError:
        pass
    try:
        stream.close()
    except Exception:
        pass


def _origin_allowed(origin: str | None) -> bool:
    allowed = current_app.config["CORS_ORIGINS"]
    if not origin:
        # Не браузер (диагностика/CLI). Токен всё равно обязателен.
        return True
    return origin in allowed


def _authenticate(token: str):
    try:
        payload = decode_token(token)
    except Exception:
        return None, "Сессия терминала недействительна. Откройте терминал заново."

    if payload.get("type") != "access" or payload.get("scope") != "terminal":
        return None, "Неверный тип токена для терминала."

    jti = payload.get("jti")
    if jti and db.session.query(TokenBlocklist.id).filter_by(jti=jti).first():
        return None, "Сессия терминала была отозвана. Откройте терминал заново."

    try:
        user_id = int(payload.get("sub"))
    except (TypeError, ValueError):
        return None, "Некорректный идентификатор пользователя."

    user = db.session.get(User, user_id)
    if user is None or not user.is_active:
        return None, "Пользователь недоступен."

    return user, None


def register_terminal_routes(sock) -> None:
    @sock.route("/ws/terminal")
    def terminal(ws):
        if not _origin_allowed(request.headers.get("Origin")):
            ws.send("Доступ к терминалу запрещён для этого Origin.\r\n")
            return

        token = request.cookies.get(current_app.config["TERMINAL_COOKIE_NAME"], "")
        user, error = _authenticate(token) if token else (None, "Не передан токен терминала.")
        if error:
            ws.send(f"{error}\r\n")
            return

        try:
            container = sandbox_service.get_running_container(user.id)
        except sandbox_service.SandboxNotRunning as exc:
            ws.send(f"{exc}\r\n")
            return
        except sandbox_service.SandboxUnavailable as exc:
            ws.send(f"{exc}\r\n")
            return

        try:
            cols = _parse_dimension(request.args.get("cols"), DEFAULT_COLS, 500)
            rows = _parse_dimension(request.args.get("rows"), DEFAULT_ROWS, 200)
            exec_id, stream = sandbox_service.open_terminal_stream(user.id, cols=cols, rows=rows)
        except sandbox_service.SandboxError as exc:
            ws.send(f"{exc}\r\n")
            return

        _touch(user.id)

        stop_event = threading.Event()

        def pump_container_output() -> None:
            try:
                while not stop_event.is_set():
                    chunk = docker_socket_read(stream, 4096)
                    if not chunk:
                        break
                    ws.send(chunk.decode("utf-8", "replace"))
            except Exception:
                logger.debug("Terminal stream closed for user %s", user.id)
            finally:
                if not stop_event.is_set():
                    try:
                        ws.send("\r\n[сессия завершена]\r\n")
                    except Exception:
                        pass
                stop_event.set()
                try:
                    ws.close()
                except Exception:
                    pass

        reader = threading.Thread(
            target=pump_container_output,
            name=f"terminal-{user.id}",
            daemon=True,
        )
        reader.start()

        try:
            while not stop_event.is_set():
                message = ws.receive()
                if message is None:
                    break
                if isinstance(message, str):
                    if message.startswith(RESIZE_PREFIX):
                        size = _parse_resize(message)
                        if size is not None:
                            sandbox_service.resize_terminal(exec_id, *size)
                        continue
                    message = message.encode("utf-8")
                sandbox_service.write_terminal(stream, message)
                # Терминал присылает много мелких сообщений; пишем в БД
                # не чаще раза в 10 секунд на процесс.
                _touch(user.id, throttle=True)
        except Exception:
            logger.debug("Terminal websocket closed for user %s", container.id)
        finally:
            stop_event.set()
            _close_stream(stream)
            try:
                ws.close()
            except Exception:
                pass
