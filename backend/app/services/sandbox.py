"""Управление учебной Docker-песочницей.

Один пользователь = одна внутренняя сеть + контейнер песочницы + контейнер-цель.
Сеть создаётся с internal=True, поэтому у контейнеров нет выхода в интернет.
Источником истины о состоянии песочницы является Docker (labels securelab.*).
"""

import logging
import os
import time
from pathlib import PurePosixPath

import docker
from docker.errors import APIError, DockerException, ImageNotFound, NotFound
from flask import current_app

from .locks import LockBusy, user_lock

logger = logging.getLogger(__name__)

BUSY_MESSAGE = "Песочница уже запускается или останавливается. Повторите через несколько секунд."

TARGET_ALIAS = "target"
MANAGED_LABEL = "securelab.managed"
OWNER_LABEL = "securelab.owner"
ROLE_LABEL = "securelab.role"

# Файлы, в которые студент записывает ответ. Путь нужен backend, чтобы сохранить
# решение в историю попыток; проверочные скрипты используют те же файлы.
ANSWER_FILES = {
    "port_scan.sh": "/home/student/answer.txt",
    "http_headers.sh": "/home/student/http_headers.txt",
    "hidden_path.sh": "/home/student/hidden_path.txt",
    "service_banners.sh": "/home/student/banners.txt",
    "firewall_rules.sh": "/home/student/firewall_rules.txt",
    "sqli_login.sh": "/home/student/sqli.txt",
    "command_injection.sh": "/home/student/cmdinj.txt",
    "web_bruteforce.sh": "/home/student/bruteforce.txt",
    "idor_access.sh": "/home/student/idor.txt",
    "cookie_tampering.sh": "/home/student/cookie.txt",
}

MAX_ANSWER_CHARS = 4000

_client = None


class SandboxError(Exception):
    """Базовая ошибка песочницы."""


class SandboxUnavailable(SandboxError):
    """Docker недоступен или образ песочницы не собран."""


class SandboxNotRunning(SandboxError):
    """У пользователя нет запущенной песочницы."""


class SandboxBusy(SandboxError):
    """Операция над песочницей пользователя уже выполняется."""


def get_client():
    """Ленивое подключение к Docker daemon через unix-socket."""
    global _client

    if _client is not None:
        return _client

    try:
        client = docker.from_env()
        client.ping()
    except DockerException as exc:
        raise SandboxUnavailable(
            "Docker недоступен. Убедитесь, что Docker запущен, а backend "
            "имеет доступ к /var/run/docker.sock."
        ) from exc

    _client = client
    return _client


def _labels(user_id: int, role: str) -> dict:
    return {
        MANAGED_LABEL: "true",
        OWNER_LABEL: str(user_id),
        ROLE_LABEL: role,
    }


def _container_filter(user_id: int, role: str | None = None) -> dict:
    labels = [f"{MANAGED_LABEL}=true", f"{OWNER_LABEL}={user_id}"]
    if role:
        labels.append(f"{ROLE_LABEL}={role}")
    return {"label": labels}


def _network_filter(user_id: int) -> dict:
    return {"label": [f"{MANAGED_LABEL}=true", f"{OWNER_LABEL}={user_id}"]}


def _cleanup_user_unlocked(user_id: int, client=None) -> None:
    """Удаляет все контейнеры и сети пользователя (идемпотентно)."""
    client = client or get_client()

    try:
        containers = client.containers.list(
            all=True,
            filters=_container_filter(user_id),
        )
    except DockerException as exc:
        raise SandboxUnavailable("Не удалось получить контейнеры Docker.") from exc

    for container in containers:
        try:
            container.remove(force=True, v=True)
        except NotFound:
            continue
        except APIError:
            logger.warning("Не удалось удалить контейнер %s", container.id, exc_info=True)

    try:
        networks = client.networks.list(filters=_network_filter(user_id))
    except DockerException as exc:
        raise SandboxUnavailable("Не удалось получить сети Docker.") from exc

    for network in networks:
        try:
            network.remove()
        except NotFound:
            continue
        except APIError:
            logger.warning("Не удалось удалить сеть %s", network.id, exc_info=True)


def cleanup_user(user_id: int, client=None) -> None:
    """Удаляет ресурсы пользователя, сериализуя операцию per-user блокировкой."""
    try:
        with user_lock(user_id):
            _cleanup_user_unlocked(user_id, client)
    except LockBusy as exc:
        raise SandboxBusy(BUSY_MESSAGE) from exc


def find_container(user_id: int, role: str):
    client = get_client()
    try:
        containers = client.containers.list(
            all=True,
            filters=_container_filter(user_id, role),
        )
    except DockerException as exc:
        raise SandboxUnavailable("Не удалось получить состояние песочницы.") from exc

    return containers[0] if containers else None


def get_status(user_id: int) -> dict:
    """Возвращает статус, пригодный для отображения в UI."""
    try:
        container = find_container(user_id, "sandbox")
    except SandboxUnavailable as exc:
        return {"status": "unavailable", "message": str(exc)}

    if container is None:
        return {"status": "stopped"}

    try:
        container.reload()
    except NotFound:
        return {"status": "stopped"}

    state = container.attrs.get("State", {})
    status = state.get("Status") or container.status

    if status != "running":
        return {
            "status": "stopped",
            "message": "Контейнер песочницы остановлен. Запустите её заново.",
        }

    return {
        "status": "running",
        "target_host": TARGET_ALIAS,
        "started_at": state.get("StartedAt"),
    }


def list_sandbox_containers() -> list[dict]:
    """Возвращает все managed-контейнеры песочниц (для админ-панели)."""
    client = get_client()
    try:
        containers = client.containers.list(
            all=True,
            filters={"label": [f"{MANAGED_LABEL}=true", f"{ROLE_LABEL}=sandbox"]},
        )
    except DockerException as exc:
        raise SandboxUnavailable("Не удалось получить контейнеры песочниц.") from exc

    rows: list[dict] = []
    for container in containers:
        try:
            container.reload()
        except NotFound:
            continue
        owner = container.labels.get(OWNER_LABEL)
        try:
            owner_id = int(owner) if owner is not None else None
        except (TypeError, ValueError):
            owner_id = None

        state = container.attrs.get("State", {})
        rows.append(
            {
                "user_id": owner_id,
                "container_id": container.short_id,
                "name": container.name,
                "status": state.get("Status") or container.status,
                "started_at": state.get("StartedAt"),
            }
        )
    return rows


def _wait_until_running(container, attempts: int = 20) -> bool:
    for _ in range(attempts):
        try:
            container.reload()
        except NotFound:
            return False
        if container.status == "running":
            return True
        time.sleep(0.2)
    return False


def _start_sandbox_unlocked(user_id: int) -> dict:
    """Пересоздаёт песочницу пользователя и возвращает её статус."""
    client = get_client()
    sandbox_image = current_app.config["SANDBOX_IMAGE"]
    target_image = current_app.config["TARGET_IMAGE"]

    for image in (sandbox_image, target_image):
        try:
            client.images.get(image)
        except ImageNotFound as exc:
            raise SandboxUnavailable(
                f"Образ «{image}» не найден. Выполните "
                "`docker compose up --build`, чтобы собрать образы песочницы и узла-цели."
            ) from exc
        except DockerException as exc:
            raise SandboxUnavailable("Не удалось проверить образ песочницы.") from exc

    _cleanup_user_unlocked(user_id, client)

    network = None
    try:
        network = client.networks.create(
            name=f"securelab-net-{user_id}-{int(time.time())}",
            driver="bridge",
            internal=True,
            labels={
                MANAGED_LABEL: "true",
                OWNER_LABEL: str(user_id),
                ROLE_LABEL: "network",
            },
        )

        target_networking = client.api.create_networking_config(
            {
                network.name: client.api.create_endpoint_config(
                    aliases=[TARGET_ALIAS],
                )
            }
        )

        client.containers.run(
            image=target_image,
            command=["python3", "/opt/securelab/target.py"],
            name=f"securelab-target-{user_id}",
            hostname=TARGET_ALIAS,
            detach=True,
            network=network.name,
            networking_config=target_networking,
            labels=_labels(user_id, "target"),
            read_only=True,
            tmpfs={"/tmp": "size=16m,nosuid"},
            environment={"PYTHONDONTWRITEBYTECODE": "1"},
            mem_limit="96m",
            pids_limit=64,
            cap_drop=["ALL"],
            security_opt=["no-new-privileges:true"],
            restart_policy={"Name": "no"},
        )

        sandbox = client.containers.run(
            image=sandbox_image,
            command=[
                "/bin/sh",
                "-c",
                "cp /opt/securelab/bashrc /home/student/.bashrc && exec sleep infinity",
            ],
            name=f"securelab-sandbox-{user_id}",
            hostname="securelab",
            detach=True,
            network=network.name,
            labels=_labels(user_id, "sandbox"),
            working_dir="/home/student",
            environment={
                "TARGET_HOST": TARGET_ALIAS,
                "TERM": "xterm-256color",
            },
            read_only=True,
            tmpfs={
                # 0755 нужен root-проверкам: при cap_drop ALL root не имеет
                # CAP_DAC_OVERRIDE и должен иметь право пройти в /home/student.
                "/home/student": "size=32m,uid=1000,gid=1000,mode=0755",
                "/tmp": "size=16m,nosuid",
            },
            mem_limit=current_app.config["SANDBOX_MEMORY_LIMIT"],
            nano_cpus=int(float(current_app.config["SANDBOX_CPU_LIMIT"]) * 1_000_000_000),
            pids_limit=256,
            cap_drop=["ALL"],
            security_opt=["no-new-privileges:true"],
            restart_policy={"Name": "no"},
        )

        if not _wait_until_running(sandbox):
            raise SandboxUnavailable("Контейнер песочницы не запустился. Проверьте логи backend.")
    except SandboxError:
        _cleanup_user_unlocked(user_id, client)
        raise
    except (APIError, DockerException, OSError) as exc:
        logger.exception("Sandbox start failed for user %s", user_id)
        _cleanup_user_unlocked(user_id, client)
        raise SandboxUnavailable(f"Не удалось запустить песочницу: {exc}") from exc

    return get_status(user_id)


def start_sandbox(user_id: int) -> dict:
    """Запускает песочницу под per-user блокировкой."""
    try:
        with user_lock(user_id):
            return _start_sandbox_unlocked(user_id)
    except LockBusy as exc:
        raise SandboxBusy(BUSY_MESSAGE) from exc


def stop_sandbox(user_id: int) -> None:
    cleanup_user(user_id)


def get_running_container(user_id: int):
    container = find_container(user_id, "sandbox")
    if container is None:
        raise SandboxNotRunning("Песочница не запущена.")

    try:
        container.reload()
    except NotFound as exc:
        raise SandboxNotRunning("Контейнер песочницы не найден.") from exc

    if container.status != "running":
        raise SandboxNotRunning("Песочница остановлена.")

    return container


def run_check(user_id: int, script_path: str) -> tuple[bool, str]:
    """Запускает проверочный скрипт внутри контейнера песочницы."""
    container = get_running_container(user_id)

    try:
        result = container.exec_run(
            cmd=["/bin/bash", script_path],
            workdir="/home/student",
            user="root",
            demux=False,
        )
    except (APIError, DockerException) as exc:
        raise SandboxUnavailable("Не удалось запустить проверку в контейнере.") from exc

    output = result.output or b""
    if isinstance(output, str):
        text = output
    else:
        text = output.decode("utf-8", "replace")

    return result.exit_code == 0, text.strip()


def answer_file_for(script_path: str) -> str | None:
    """Возвращает путь к файлу ответа для проверочного скрипта."""
    return ANSWER_FILES.get(PurePosixPath(script_path).name)


def read_answer(user_id: int, script_path: str) -> str:
    """Читает ответ студента из песочницы, не прерывая проверку при ошибке."""
    path = answer_file_for(script_path)
    if path is None:
        return ""

    try:
        container = get_running_container(user_id)
        result = container.exec_run(
            cmd=["cat", path],
            user="root",
            demux=False,
        )
    except (SandboxError, APIError, DockerException):
        logger.warning("Не удалось прочитать файл ответа %s", path, exc_info=True)
        return ""

    if result.exit_code != 0:
        return ""

    output = result.output or b""
    text = output if isinstance(output, str) else output.decode("utf-8", "replace")
    return text[:MAX_ANSWER_CHARS].strip()


def resize_terminal(exec_id: str, cols: int, rows: int) -> None:
    """Сообщает PTY внутри контейнера реальный размер браузерного терминала.

    Без этого bash/readline считает экран равным дефолтным 80x24 и рисует
    промпт в строках, которых нет в xterm, из-за чего ввод пропадает из виду.
    """
    client = get_client()
    try:
        client.api.exec_resize(exec_id, height=rows, width=cols)
    except (APIError, DockerException):
        logger.debug("Не удалось изменить размер терминала", exc_info=True)


def open_terminal_stream(user_id: int, cols: int | None = None, rows: int | None = None):
    """Открывает интерактивный bash внутри песочницы через Docker exec."""
    container = get_running_container(user_id)
    client = get_client()

    try:
        exec_id = client.api.exec_create(
            container.id,
            cmd=["/bin/bash", "-i"],
            stdin=True,
            tty=True,
            environment={
                "TERM": "xterm-256color",
                "TARGET_HOST": TARGET_ALIAS,
            },
            workdir="/home/student",
        )["Id"]
        stream = client.api.exec_start(exec_id, tty=True, socket=True)
        if cols and rows:
            # Docker не даёт менять размер ещё не запущенного exec,
            # поэтому выставляем его сразу после старта процесса.
            resize_terminal(exec_id, cols, rows)
    except (APIError, DockerException, KeyError) as exc:
        raise SandboxUnavailable("Не удалось открыть терминал песочницы.") from exc

    # Интерактивная сессия не должна обрываться по таймауту HTTP-клиента.
    for candidate in (stream, getattr(stream, "_sock", None)):
        if candidate is not None and hasattr(candidate, "settimeout"):
            try:
                candidate.settimeout(None)
            except OSError:
                pass

    return exec_id, stream


def write_terminal(stream, data: bytes) -> None:
    # exec_start(socket=True) over a unix socket возвращает socket.SocketIO,
    # открытый только на чтение. Писать нужно в нижележащий raw-сокет.
    raw = getattr(stream, "_sock", stream)
    if hasattr(raw, "sendall"):
        raw.sendall(data)
    elif hasattr(raw, "send"):
        raw.send(data)
    elif hasattr(stream, "write"):
        stream.write(data)
        flush = getattr(stream, "flush", None)
        if flush:
            flush()
    else:
        os.write(raw.fileno(), data)
