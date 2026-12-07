#!/usr/bin/env python3
"""Учебный узел-цель SecureLab.

Сервисы:
- 2222 — SSH-баннер;
- 3306 — MySQL-баннер;
- 8080 — HTTP с учебными заголовками, robots.txt и скрытым путём.

Контейнер запускается только во внутренней Docker-сети песочницы и не имеет
выхода в интернет.
"""

import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "0.0.0.0"

LESSON_HEADER = "SL-HEADER-7f3a9c"
HIDDEN_PATH = "/secret-ops-9c1e"
FLAG = "SL{content_discovery_9c1e}"

BANNERS = {
    2222: b"SSH-2.0-OpenSSH_9.7p1 SecureLab training node\r\n",
    3306: b"MySQL 8.0.36-SecureLab training database\n",
}


class TargetHTTPHandler(BaseHTTPRequestHandler):
    """Минимальный HTTP-сервер с учебным содержимым."""

    server_version = "nginx/1.27.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, _format, *_args):  # noqa: A003 - сигнатура stdlib
        # Не засоряем логи target-контейнера запросами студентов.
        pass

    def _send(
        self,
        status: int,
        body: bytes,
        content_type: str = "text/plain; charset=utf-8",
    ) -> None:
        self.send_response(status)
        self.send_header("X-SecureLab-Lesson", LESSON_HEADER)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_GET(self):  # noqa: N802 - сигнатура stdlib
        path = self.path.split("?", 1)[0]

        if path == "/":
            body = (
                "SecureLab training target\n"
                "HTTP service is running. Inspect response headers.\n"
            ).encode("utf-8")
            self._send(200, body)
        elif path == "/robots.txt":
            body = (
                "User-agent: *\n"
                "Disallow: /admin\n"
                f"Disallow: {HIDDEN_PATH}\n"
            ).encode("utf-8")
            self._send(200, body)
        elif path == HIDDEN_PATH:
            body = (
                "SecureLab hidden operations console\n"
                f"Flag: {FLAG}\n"
            ).encode("utf-8")
            self._send(200, body)
        else:
            self._send(404, b"404 Not Found\n")

    def do_HEAD(self):  # noqa: N802 - сигнатура stdlib
        self.do_GET()


def handle_banner_client(connection: socket.socket, banner: bytes) -> None:
    try:
        connection.settimeout(2)
        connection.sendall(banner)
        try:
            connection.recv(1024)
        except OSError:
            pass
        time.sleep(0.1)
    except OSError:
        pass
    finally:
        try:
            connection.close()
        except OSError:
            pass


def serve_banner_port(port: int, banner: bytes) -> None:
    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        server.bind((HOST, port))
        server.listen(64)
    except OSError as exc:
        print(f"[target] cannot bind {port}: {exc}", file=sys.stderr)
        return

    print(f"[target] banner service listening on {port}", flush=True)

    while True:
        try:
            connection, _ = server.accept()
        except OSError:
            break
        threading.Thread(
            target=handle_banner_client,
            args=(connection, banner),
            daemon=True,
        ).start()


def serve_http() -> None:
    try:
        server = ThreadingHTTPServer((HOST, 8080), TargetHTTPHandler)
    except OSError as exc:
        print(f"[target] cannot bind 8080: {exc}", file=sys.stderr)
        return

    print("[target] HTTP service listening on 8080", flush=True)
    server.serve_forever()


def main() -> None:
    print("[target] SecureLab training target starting", flush=True)

    threading.Thread(target=serve_http, daemon=True).start()
    for port, banner in BANNERS.items():
        threading.Thread(
            target=serve_banner_port,
            args=(port, banner),
            daemon=True,
        ).start()

    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
