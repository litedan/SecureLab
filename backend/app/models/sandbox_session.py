from datetime import datetime, timezone

from ..extensions import db


class SandboxSession(db.Model):
    """Текущая/последняя песочница пользователя и время активности.

    Одна строка на пользователя: при повторном запуске обновляется.
    Используется фоновым janitor-ом для остановки простаивающих песочниц
    и админ-панелью для отображения активных сессий.
    """

    __tablename__ = "sandbox_sessions"

    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    sandbox_name = db.Column(db.String(160), nullable=True)
    started_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    last_activity_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        index=True,
    )
    stopped_at = db.Column(db.DateTime(timezone=True), nullable=True, index=True)

    user = db.relationship(
        "User",
        backref=db.backref(
            "sandbox_session",
            uselist=False,
            cascade="all, delete-orphan",
        ),
    )

    @property
    def is_active(self) -> bool:
        return self.stopped_at is None

    def to_dict(self) -> dict:
        return {
            "user_id": self.user_id,
            "sandbox_name": self.sandbox_name,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "last_activity_at": (
                self.last_activity_at.isoformat() if self.last_activity_at else None
            ),
            "stopped_at": self.stopped_at.isoformat() if self.stopped_at else None,
            "is_active": self.is_active,
        }
