"""Метрики нагрузки контейнеров песочницы (CPU, память, сеть).

Фоновый поток раз в интервал опрашивает Docker stats для активных
SandboxSession и складывает точки в кольцевой буфер в памяти процесса.
Новых таблиц и привилегий не требуется: используются только labels
securelab.* и штатный container.stats(stream=False).
"""

import logging
import threading
import time
from collections import deque
from datetime import datetime, timezone

from docker.errors import APIError, DockerException

from ..extensions import db
from ..models import Scenario, Submission
from . import sandbox as sandbox_service
from . import sessions

logger = logging.getLogger(__name__)

MAX_SAMPLES = 300
SAMPLE_INTERVAL_SECONDS = 2.0
ROLES = ("sandbox", "target")

_lock = threading.RLock()
_buffers: dict[int, deque] = {}
_previous: dict[tuple[int, str], dict] = {}


def _iso_utc(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def _number(value, default=0.0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _int(value, default: int = 0) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def clear(user_id: int) -> None:
    """Очищает буфер и прошлые замеры пользователя."""
    with _lock:
        _buffers.pop(user_id, None)
        for key in [key for key in _previous if key[0] == user_id]:
            _previous.pop(key, None)


def clear_all() -> None:
    """Полная очистка памяти (используется в тестах)."""
    with _lock:
        _buffers.clear()
        _previous.clear()


def get_samples(user_id: int) -> list[dict]:
    """Возвращает копию последних точек пользователя."""
    with _lock:
        buffer = _buffers.get(user_id)
        return list(buffer) if buffer else []


def _previous_for(user_id: int, role: str) -> dict | None:
    with _lock:
        return _previous.get((user_id, role))


def _store_previous(user_id: int, role: str, value: dict) -> None:
    with _lock:
        _previous[(user_id, role)] = value


def _add_sample(user_id: int, sample: dict) -> None:
    with _lock:
        buffer = _buffers.get(user_id)
        if buffer is None:
            buffer = deque(maxlen=MAX_SAMPLES)
            _buffers[user_id] = buffer
        buffer.append(sample)


def _read_stats(
    user_id: int,
    role: str,
    container,
    now_mono: float,
) -> dict | None:
    """Снимает один замер container.stats и считает дельты к прошлому."""
    try:
        stats = container.stats(stream=False) or {}
    except (APIError, DockerException):
        logger.debug("Не удалось получить stats контейнера %s/%s", user_id, role)
        return None
    except Exception:  # pragma: no cover - защита фонового потока
        logger.warning("Ошибка чтения stats контейнера %s/%s", user_id, role, exc_info=True)
        return None

    cpu_stats = stats.get("cpu_stats") or {}
    cpu_usage = cpu_stats.get("cpu_usage") or {}
    cpu_total = _int(cpu_usage.get("total_usage"))

    memory_stats = stats.get("memory_stats") or {}
    mem_usage = _int(memory_stats.get("usage"))
    mem_mb = round(mem_usage / (1024 * 1024), 2)

    networks = stats.get("networks") or {}
    eth0 = networks.get("eth0") or {}
    rx_bytes = _int(eth0.get("rx_bytes"))
    tx_bytes = _int(eth0.get("tx_bytes"))

    previous = _previous_for(user_id, role)
    cpu = 0.0
    rx_bps = 0.0
    tx_bps = 0.0

    if previous is not None:
        elapsed = now_mono - previous["ts"]
        if elapsed > 0:
            cpu_delta = max(0, cpu_total - previous["cpu_total"])
            cpu = round(cpu_delta / elapsed / 1_000_000_000 * 100.0, 2)
            rx_bps = round(max(0, rx_bytes - previous["rx"]) / elapsed, 1)
            tx_bps = round(max(0, tx_bytes - previous["tx"]) / elapsed, 1)

    _store_previous(
        user_id,
        role,
        {
            "ts": now_mono,
            "cpu_total": cpu_total,
            "rx": rx_bytes,
            "tx": tx_bytes,
        },
    )

    return {
        "cpu": cpu,
        "mem_mb": mem_mb,
        "rx_bps": rx_bps,
        "tx_bps": tx_bps,
    }


def sample_user(
    user_id: int,
    *,
    now_mono: float | None = None,
    now: datetime | None = None,
) -> dict | None:
    """Снимает один замер песочницы и target пользователя.

    При SandboxUnavailable или отсутствии контейнеров буфер очищается,
    чтобы API вернул пустой набор точек без ошибки.
    """
    try:
        sandbox_container = sandbox_service.find_container(user_id, "sandbox")
        target_container = sandbox_service.find_container(user_id, "target")
    except sandbox_service.SandboxUnavailable:
        clear(user_id)
        return None

    containers = {"sandbox": sandbox_container, "target": target_container}
    if any(container is None for container in containers.values()):
        clear(user_id)
        return None
    if any(
        getattr(container, "status", "running") != "running" for container in containers.values()
    ):
        clear(user_id)
        return None

    timestamp = now or datetime.now(timezone.utc)
    mono = time.monotonic() if now_mono is None else now_mono

    payload: dict = {"ts": _iso_utc(timestamp)}
    for role in ROLES:
        readings = _read_stats(user_id, role, containers[role], mono)
        if readings is None:
            return None
        payload[role] = readings

    _add_sample(user_id, payload)
    return payload


def sample_active_sessions() -> list[int]:
    """Опрашивает Docker только для пользователей с активной сессией."""
    active = sessions.active_sessions()
    active_ids = [session.user_id for session in active]

    with _lock:
        stale_users = set(_buffers) - set(active_ids)
    for user_id in stale_users:
        clear(user_id)

    for user_id in active_ids:
        sample_user(user_id)
    return active_ids


def get_check_events(user_id: int, slug: str | None, limit: int = 100) -> list[dict]:
    """События проверок сценария без answer/output/check_script."""
    if not slug:
        return []

    scenario = Scenario.query.filter_by(slug=slug, is_active=True).first()
    if scenario is None:
        return []

    submissions = (
        Submission.query.filter_by(user_id=user_id, scenario_id=scenario.id)
        .order_by(Submission.created_at.desc())
        .limit(limit)
        .all()
    )
    submissions.reverse()
    return [
        {
            "ts": _iso_utc(item.created_at),
            "type": "check",
            "passed": bool(item.passed),
        }
        for item in submissions
    ]


def _loop(app, interval: float) -> None:
    logger.info("Сбор метрик песочниц запущен (интервал %s с)", interval)
    while True:
        with app.app_context():
            try:
                sample_active_sessions()
            except Exception:  # pragma: no cover - фоновый поток не должен падать
                logger.exception("Ошибка сбора метрик песочниц")
                db.session.rollback()
            finally:
                db.session.remove()
        time.sleep(interval)


def start_collector(app) -> threading.Thread | None:
    if app.config.get("TESTING") or not app.config.get("SANDBOX_METRICS_ENABLED", True):
        return None

    interval = max(
        0.5, float(app.config.get("SANDBOX_METRICS_INTERVAL_SECONDS", SAMPLE_INTERVAL_SECONDS))
    )
    thread = threading.Thread(
        target=_loop,
        args=(app, interval),
        name="sandbox-metrics",
        daemon=True,
    )
    thread.start()
    return thread
