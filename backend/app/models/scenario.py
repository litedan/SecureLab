from datetime import datetime, timezone

from ..extensions import db


class Scenario(db.Model):
    __tablename__ = "scenarios"

    id = db.Column(db.Integer, primary_key=True)
    slug = db.Column(db.String(80), unique=True, nullable=False, index=True)
    title = db.Column(db.String(160), nullable=False)
    summary = db.Column(db.String(400), nullable=False)
    description = db.Column(db.Text, nullable=False)
    difficulty = db.Column(db.String(40), nullable=False, default="Начальный")
    category = db.Column(db.String(80), nullable=False, default="Сеть")
    estimated_minutes = db.Column(db.Integer, nullable=False, default=10)
    points = db.Column(db.Integer, nullable=False, default=100)
    target_host = db.Column(db.String(120), nullable=False, default="target")
    check_script = db.Column(
        db.String(255),
        nullable=False,
        default="/opt/securelab/check.sh",
    )
    order_index = db.Column(db.Integer, nullable=False, default=0)
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    submissions = db.relationship(
        "Submission",
        back_populates="scenario",
        cascade="all, delete-orphan",
        order_by="Submission.created_at.desc()",
    )

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "slug": self.slug,
            "title": self.title,
            "summary": self.summary,
            "description": self.description,
            "difficulty": self.difficulty,
            "category": self.category,
            "estimated_minutes": self.estimated_minutes,
            "points": self.points,
            "target_host": self.target_host,
            "check_script": self.check_script,
        }
