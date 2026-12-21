#!/usr/bin/env python3
"""Учебный узел-цель SecureLab.

Сервисы:
- 2222 — SSH-баннер;
- 3306 — MySQL-баннер;
- 8080 — HTTP с учебными заголовками, robots.txt, скрытым путём
  и уязвимыми маршрутами блока «Сетевые атаки».

Контейнер запускается только во внутренней Docker-сети песочницы и не имеет
выхода в интернет. Все «уязвимости» намеренные и существуют только ради
учебных заданий.
"""

import os
import signal
import socket
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "0.0.0.0"

LESSON_HEADER = "SL-HEADER-7f3a9c"
HIDDEN_PATH = "/secret-ops-9c1e"
FLAG = "SL{content_discovery_9c1e}"

SQLI_FLAG = "SL{sqli_login_7b21}"
CMDINJ_FLAG = "SL{command_injection_4d0c}"
CMDINJ_FLAG_FILE = "/tmp/securelab_cmdinj_flag.txt"
BRUTEFORCE_PASSWORD = "student2026"
IDOR_FLAG = "SL{idor_access_2f9a}"
COOKIE_FLAG = "SL{cookie_tampering_8c3e}"

BANNERS = {
    2222: b"SSH-2.0-OpenSSH_9.7p1 SecureLab training node\r\n",
    3306: b"MySQL 8.0.36-SecureLab training database\n",
}

PROFILES = {
    "1": ("student", "Студент", "student@securelab.local", "Учебный профиль."),
    "2": ("admin", "Администратор", "admin@securelab.local", f"Flag: {IDOR_FLAG}"),
    "3": ("analyst", "Аналитик", "analyst@securelab.local", "Профиль аналитика."),
}


def ensure_flag_file() -> None:
    """Создаёт файл с флагом command injection в writable /tmp."""
    try:
        with open(CMDINJ_FLAG_FILE, "w", encoding="utf-8") as handle:
            handle.write(CMDINJ_FLAG + "\n")
    except OSError as exc:
        print(f"[target] cannot write {CMDINJ_FLAG_FILE}: {exc}", file=sys.stderr)


def run_diag_command(command: str) -> str:
    """Выполняет учебную диагностическую команду через shell.

    Намеренно уязвимо: параметр host попадает в shell без экранирования.
    Процесс запускается в отдельной сессии, чтобы timeout не оставлял
    дочерние процессы после завершения запроса.
    """
    try:
        process = subprocess.Popen(  # noqa: S602 - намеренная учебная уязвимость
            command,
            shell=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            start_new_session=True,
        )
    except OSError as exc:
        return f"Command failed: {exc}\n"

    try:
        output, _ = process.communicate(timeout=5)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(os.getpgid(process.pid), signal.SIGKILL)
        except OSError:
            pass
        output, _ = process.communicate()
        output = (output or "") + "\nCommand timed out\n"
    return output or ""


def sqlite_login(username: str, password: str) -> tuple[list[tuple[str, str]], str | None]:
    """Учебный вход с конкатенацией SQL-запроса.

    Возвращает строки пользователя и текст ошибки SQL. Настоящая СУБД живёт
    только в памяти процесса target и не содержит реальных данных.
    """
    connection = sqlite3.connect(":memory:")
    try:
        cursor = connection.cursor()
        cursor.execute("CREATE TABLE users (username TEXT, password TEXT, role TEXT)")
        cursor.executemany(
            "INSERT INTO users VALUES (?, ?, ?)",
            [
                ("student", "student-pass", "user"),
                ("admin", "S3cureLab!", "admin"),
            ],
        )
        query = (
            "SELECT username, role FROM users "
            f"WHERE username = '{username}' AND password = '{password}'"
        )
        try:
            rows = cursor.execute(query).fetchall()
        except sqlite3.Error as exc:
            return [], f"SQL error: {exc}"
        return rows, None
    finally:
        connection.close()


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

    def _read_params(self) -> tuple[str, dict[str, str]]:
        parsed = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)

        if self.command == "POST":
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                length = 0
            if length > 0:
                body = self.rfile.read(length).decode("utf-8", "replace")
                form = urllib.parse.parse_qs(body, keep_blank_values=True)
                params.update(form)

        return parsed.path, {key: values[-1] for key, values in params.items()}

    def _cookies(self) -> dict[str, str]:
        cookies: dict[str, str] = {}
        for chunk in (self.headers.get("Cookie") or "").split(";"):
            if "=" in chunk:
                key, value = chunk.split("=", 1)
                cookies[key.strip()] = value.strip()
        return cookies

    def _login_page(self) -> bytes:
        return (
            "SecureLab training login\n"
            '<form method="post" action="/login">\n'
            '  <label>Логин <input name="username"></label>\n'
            '  <label>Пароль <input name="password" type="password"></label>\n'
            '  <button type="submit">Войти</button>\n'
            "</form>\n"
        ).encode("utf-8")

    def _admin_login_page(self) -> bytes:
        return (
            "SecureLab admin login\n"
            '<form method="post" action="/admin-login">\n'
            '  <label>Пароль <input name="password" type="password"></label>\n'
            '  <button type="submit">Войти</button>\n'
            "</form>\n"
        ).encode("utf-8")

    def _handle_login(self, params: dict[str, str]) -> None:
        username = params.get("username", "")
        password = params.get("password", "")
        rows, error = sqlite_login(username, password)

        if error is not None:
            self._send(500, f"Ошибка базы данных: {error}\n".encode("utf-8"))
            return

        if rows:
            body = (
                "Доступ разрешён.\n"
                f"Пользователь: {rows[0][0]}\n"
                f"Роль: {rows[0][1]}\n"
                f"Flag: {SQLI_FLAG}\n"
            ).encode("utf-8")
            self._send(200, body)
            return

        self._send(401, "401 Unauthorized: неверный логин или пароль\n".encode("utf-8"))

    def _handle_admin_login(self, params: dict[str, str]) -> None:
        password = params.get("password", "")
        if password == BRUTEFORCE_PASSWORD:
            self._send(200, "SUCCESS: доступ разрешён\n".encode("utf-8"))
            return
        self._send(401, "FAIL: неверный пароль\n".encode("utf-8"))

    def _handle_diag(self, params: dict[str, str]) -> None:
        host = params.get("host", "").strip()
        if not host:
            self._send(400, b"Usage: /diag?host=127.0.0.1\n")
            return

        command = f"ping -c 1 -W 1 {host}"
        output = run_diag_command(command)
        body = f"$ {command}\n{output}".encode("utf-8")
        self._send(200, body)

    def _handle_profile(self, params: dict[str, str]) -> None:
        profile_id = params.get("id", "").strip()
        profile = PROFILES.get(profile_id)
        if profile is None:
            self._send(404, b"404 Profile not found\n")
            return

        username, role, email, note = profile
        body = (
            f"Profile id: {profile_id}\n"
            f"Username: {username}\n"
            f"Role: {role}\n"
            f"Email: {email}\n"
            f"{note}\n"
        ).encode("utf-8")
        self._send(200, body)

    def _handle_cabinet(self) -> None:
        if self._cookies().get("role") != "admin":
            self._send(403, "403 Forbidden: требуется роль администратора\n".encode("utf-8"))
            return

        body = (
            "SecureLab admin cabinet\n"
            f"Flag: {COOKIE_FLAG}\n"
        ).encode("utf-8")
        self._send(200, body)

    def do_GET(self):  # noqa: N802 - сигнатура stdlib
        path, params = self._read_params()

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
        elif path == "/login":
            self._send(200, self._login_page(), "text/html; charset=utf-8")
        elif path == "/diag":
            self._handle_diag(params)
        elif path == "/admin-login":
            self._send(200, self._admin_login_page(), "text/html; charset=utf-8")
        elif path == "/api/profile":
            self._handle_profile(params)
        elif path in {"/cabinet", "/admin-panel"}:
            self._handle_cabinet()
        else:
            self._send(404, b"404 Not Found\n")

    def do_POST(self):  # noqa: N802 - сигнатура stdlib
        path, params = self._read_params()

        if path == "/login":
            self._handle_login(params)
        elif path == "/admin-login":
            self._handle_admin_login(params)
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
    ensure_flag_file()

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
