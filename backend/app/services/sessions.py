"""Учёт активности песочниц для очистки по таймауту простоя."""

import threading
from datetime import datetime, timezone

from ..extensions import db
from ..models import SandboxSession

TOUCH_THROTTLE_SECONDS = 10

_touch_lock = threading.Lock()
_last_touch: dict[int, float] = {}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def touch(
    user_id: int,
    *,
    sandbox_name: str | None = None,
    throttle: bool = False,
) -> SandboxSession | None:
    """Отмечает активность пользователя в песочнице.

    При throttle=True запись в БД выполняется не чаще раза в
    TOUCH_THROTTLE_SECONDS на процесс — терминал может присылать много
    мелких сообщений.
    """
    now = utcnow()

    if throttle:
        with _touch_lock:
            last = _last_touch.get(user_id)
            if last is not None and (now.timestamp() - last) < TOUCH_THROTTLE_SECONDS:
                return None
            _last_touch[user_id] = now.timestamp()

    session = db.session.get(SandboxSession, user_id)
    if session is None:
        session = SandboxSession(
            user_id=user_id,
            sandbox_name=sandbox_name,
            started_at=now,
            last_activity_at=now,
        )
        db.session.add(session)
    else:
        if session.stopped_at is not None:
            session.started_at = now
        session.stopped_at = None
        session.last_activity_at = now
        if sandbox_name:
            session.sandbox_name = sandbox_name

    db.session.commit()
    return session


def mark_stopped(user_id: int) -> None:
    session = db.session.get(SandboxSession, user_id)
    if session is None or session.stopped_at is not None:
        return
    session.stopped_at = utcnow()
    db.session.commit()


def active_sessions() -> list[SandboxSession]:
    return (
        SandboxSession.query.filter(SandboxSession.stopped_at.is_(None))
        .order_by(SandboxSession.last_activity_at.desc())
        .all()
    )


def get_session(user_id: int) -> SandboxSession | None:
    return db.session.get(SandboxSession, user_id)
