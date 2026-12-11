from datetime import datetime, timezone

from ..extensions import db


class UserAvatar(db.Model):
    """Аватар пользователя хранится в БД, чтобы переживать перезапуски."""

    __tablename__ = "user_avatars"

    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    mime_type = db.Column(db.String(40), nullable=False)
    data = db.Column(db.LargeBinary, nullable=False)
    updated_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    user = db.relationship("User", back_populates="avatar")
