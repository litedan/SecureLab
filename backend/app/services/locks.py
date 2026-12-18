"""Сериализация операций над песочницей одного пользователя.

В PostgreSQL используется session-level advisory lock на отдельном соединении
(работает между процессами Gunicorn), для SQLite/локальной разработки —
in-process набор занятых user_id.
"""

import logging
import threading
from contextlib import contextmanager

from sqlalchemy import text

from ..extensions import db

logger = logging.getLogger(__name__)

# Пространство ключей per-user блокировок ("SLLK").
LOCK_NAMESPACE = 0x534C4C4B

_held_users: set[int] = set()
_held_guard = threading.Lock()


class LockBusy(Exception):
    """Блокировка уже удерживается другим запросом."""


def _lock_key(user_id: int) -> int:
    return (LOCK_NAMESPACE << 32) | (int(user_id) & 0xFFFFFFFF)


@contextmanager
def user_lock(user_id: int):
    if db.engine.dialect.name == "postgresql":
        key = _lock_key(user_id)
        connection = db.engine.connect()
        try:
            acquired = bool(
                connection.execute(
                    text("SELECT pg_try_advisory_lock(:key)"),
                    {"key": key},
                ).scalar()
            )
            if not acquired:
                raise LockBusy(f"Пользователь {user_id} уже удерживает блокировку.")
            try:
                yield
            finally:
                try:
                    connection.execute(
                        text("SELECT pg_advisory_unlock(:key)"),
                        {"key": key},
                    )
                    connection.commit()
                except Exception:
                    # Если освободить не удалось, возвращаем соединение
                    # неисправным: при закрытии PostgreSQL снимет session lock.
                    connection.invalidate()
                    logger.warning(
                        "Не удалось снять advisory lock пользователя %s",
                        user_id,
                        exc_info=True,
                    )
        finally:
            connection.close()
        return

    with _held_guard:
        if user_id in _held_users:
            raise LockBusy(f"Пользователь {user_id} уже удерживает блокировку.")
        _held_users.add(user_id)
    try:
        yield
    finally:
        with _held_guard:
            _held_users.discard(user_id)
