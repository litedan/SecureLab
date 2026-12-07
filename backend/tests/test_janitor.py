from datetime import datetime, timedelta, timezone

import app.services.janitor as janitor
from app.extensions import db
from app.models import SandboxSession, User


def _create_user(app) -> int:
    with app.app_context():
        user = User(email="idle@example.com", full_name="Idle", role="student")
        user.set_password("Passw0rd!")
        db.session.add(user)
        db.session.commit()
        return user.id


def _create_session(app, user_id: int, last_activity: datetime) -> None:
    with app.app_context():
        db.session.add(
            SandboxSession(
                user_id=user_id,
                sandbox_name=f"securelab-sandbox-{user_id}",
                started_at=last_activity,
                last_activity_at=last_activity,
            )
        )
        db.session.commit()


def test_janitor_stops_only_idle_sessions(app, monkeypatch):
    user_id = _create_user(app)
    stale = datetime.now(timezone.utc) - timedelta(hours=2)
    _create_session(app, user_id, stale)

    cleaned = []
    monkeypatch.setattr(
        janitor.sandbox_service,
        "cleanup_user",
        lambda uid: cleaned.append(uid),
    )

    with app.app_context():
        result = janitor.cleanup_idle_sandboxes()

    assert result["cleaned"] == [user_id]
    assert cleaned == [user_id]

    with app.app_context():
        session = db.session.get(SandboxSession, user_id)
        assert session.stopped_at is not None


def test_janitor_keeps_fresh_sessions(app, monkeypatch):
    user_id = _create_user(app)
    _create_session(app, user_id, datetime.now(timezone.utc))

    cleaned = []
    monkeypatch.setattr(
        janitor.sandbox_service,
        "cleanup_user",
        lambda uid: cleaned.append(uid),
    )

    with app.app_context():
        result = janitor.cleanup_idle_sandboxes()

    assert result["cleaned"] == []
    assert cleaned == []

    with app.app_context():
        session = db.session.get(SandboxSession, user_id)
        assert session.stopped_at is None


def test_janitor_force_stops_fresh_sessions(app, monkeypatch):
    user_id = _create_user(app)
    _create_session(app, user_id, datetime.now(timezone.utc))

    cleaned = []
    monkeypatch.setattr(
        janitor.sandbox_service,
        "cleanup_user",
        lambda uid: cleaned.append(uid),
    )

    with app.app_context():
        result = janitor.cleanup_idle_sandboxes(force=True)

    assert result["cleaned"] == [user_id]
    assert cleaned == [user_id]


def test_janitor_skips_when_sandbox_unavailable(app, monkeypatch):
    user_id = _create_user(app)
    stale = datetime.now(timezone.utc) - timedelta(hours=2)
    _create_session(app, user_id, stale)

    def raise_unavailable(_uid):
        raise janitor.sandbox_service.SandboxUnavailable("Docker недоступен")

    monkeypatch.setattr(janitor.sandbox_service, "cleanup_user", raise_unavailable)

    with app.app_context():
        result = janitor.cleanup_idle_sandboxes()

    assert result["cleaned"] == []

    with app.app_context():
        session = db.session.get(SandboxSession, user_id)
        assert session.stopped_at is None
