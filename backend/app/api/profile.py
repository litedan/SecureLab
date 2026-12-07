"""Личный кабинет: сводная статистика студента и последние попытки."""

from flask import Blueprint, jsonify
from flask_jwt_extended import current_user, jwt_required

from ..extensions import db
from ..models import Scenario, Submission
from ..services import sandbox as sandbox_service

profile_bp = Blueprint("profile", __name__)


@profile_bp.get("/profile")
@jwt_required()
def profile():
    user = current_user
    user_id = user.id

    total_attempts = Submission.query.filter_by(user_id=user_id).count()
    passed_attempts = Submission.query.filter_by(user_id=user_id, passed=True).count()

    solved_rows = (
        db.session.query(Scenario.id, Scenario.points)
        .join(Submission, Submission.scenario_id == Scenario.id)
        .filter(Submission.user_id == user_id, Submission.passed.is_(True))
        .distinct()
        .all()
    )
    solved_ids = {row[0] for row in solved_rows}
    points = sum(row[1] for row in solved_rows)

    total_scenarios = Scenario.query.filter_by(is_active=True).count()
    max_points = (
        db.session.query(db.func.coalesce(db.func.sum(Scenario.points), 0))
        .filter(Scenario.is_active.is_(True))
        .scalar()
        or 0
    )

    recent_rows = (
        db.session.query(
            Submission,
            Scenario.title,
            Scenario.slug,
            Scenario.points,
        )
        .join(Scenario, Scenario.id == Submission.scenario_id)
        .filter(Submission.user_id == user_id)
        .order_by(Submission.created_at.desc(), Submission.id.desc())
        .limit(10)
        .all()
    )
    recent = [
        {
            "id": submission.id,
            "scenario_title": title,
            "scenario_slug": slug,
            "passed": submission.passed,
            "score": submission.score,
            "max_score": points_available,
            "created_at": (
                submission.created_at.isoformat()
                if submission.created_at
                else None
            ),
        }
        for submission, title, slug, points_available in recent_rows
    ]

    return jsonify(
        user=user.to_dict(),
        stats={
            "total_scenarios": total_scenarios,
            "solved_scenarios": len(solved_ids),
            "total_attempts": total_attempts,
            "passed_attempts": passed_attempts,
            "points": points,
            "max_points": max_points,
        },
        sandbox=sandbox_service.get_status(user_id),
        recent_submissions=recent,
    )
