"""Фоновая очистка песочниц, которые простаивают дольше лимита."""

import logging
import threading
import time
from datetime import timedelta

from flask import current_app
from sqlalchemy import text

from ..extensions import db
from ..models import SandboxSession
from . import metrics, sessions
from . import sandbox as sandbox_service

logger = logging.getLogger(__name__)

ADVISORY_LOCK_KEY = 0x534C4A31  # "SLJ1"


def _acquire_lock() -> bool:
    if db.engine.dialect.name != "postgresql":
        return True
    return bool(
        db.session.execute(
            text("SELECT pg_try_advisory_lock(:key)"),
            {"key": ADVISORY_LOCK_KEY},
        ).scalar()
    )


def _release_lock() -> None:
    if db.engine.dialect.name != "postgresql":
        return
    try:
        db.session.execute(
            text("SELECT pg_advisory_unlock(:key)"),
            {"key": ADVISORY_LOCK_KEY},
        )
        db.session.commit()
    except Exception:  # pragma: no cover - защита от разрыва соединения
        db.session.rollback()


def cleanup_idle_sandboxes(*, force: bool = False) -> dict:
    """Останавливает простаивающие песочницы.

    force=True останавливает все активные сессии (используется админом).
    Возвращает {'checked': n, 'cleaned': [user_id, ...], 'skipped': reason?}.
    """
    if not _acquire_lock():
        return {"checked": 0, "cleaned": [], "skipped": "locked"}

    now = sessions.utcnow()
    try:
        query = SandboxSession.query.filter(SandboxSession.stopped_at.is_(None))
        if not force:
            timeout = current_app.config["SANDBOX_IDLE_TIMEOUT_SECONDS"]
            threshold = now - timedelta(seconds=timeout)
            query = query.filter(SandboxSession.last_activity_at < threshold)

        stale = query.order_by(SandboxSession.last_activity_at).all()
        cleaned: list[int] = []

        for session in stale:
            try:
                sandbox_service.cleanup_user(session.user_id)
            except (sandbox_service.SandboxBusy, sandbox_service.SandboxUnavailable) as exc:
                logger.warning(
                    "Не удалось очистить песочницу пользователя %s: %s",
                    session.user_id,
                    exc,
                )
                continue
            except Exception:  # pragma: no cover - защита фонового потока
                logger.exception("Ошибка очистки песочницы пользователя %s", session.user_id)
                continue

            session.stopped_at = now
            metrics.clear(session.user_id)
            cleaned.append(session.user_id)

        if cleaned:
            db.session.commit()
        else:
            db.session.rollback()

        if cleaned:
            logger.info("Остановлены простаивающие песочницы: %s", cleaned)

        return {"checked": len(stale), "cleaned": cleaned}
    finally:
        _release_lock()


def _loop(app, interval: int) -> None:
    logger.info("Sandbox janitor запущен (интервал %s с)", interval)
    while True:
        time.sleep(interval)
        with app.app_context():
            try:
                cleanup_idle_sandboxes()
            except Exception:  # pragma: no cover - фоновый поток не должен падать
                logger.exception("Ошибка фоновой очистки песочниц")
                db.session.rollback()


def start_janitor(app) -> None:
    if app.config.get("TESTING") or not app.config.get("SANDBOX_JANITOR_ENABLED"):
        return

    interval = max(10, int(app.config["SANDBOX_JANITOR_INTERVAL_SECONDS"]))
    thread = threading.Thread(
        target=_loop,
        args=(app, interval),
        name="sandbox-janitor",
        daemon=True,
    )
    thread.start()
