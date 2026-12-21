from flask import Blueprint, jsonify
from flask_jwt_extended import current_user, jwt_required

from ..extensions import db
from ..models import Scenario, Submission
from ..services import sandbox as sandbox_service
from ..services import sessions

scenarios_bp = Blueprint("scenarios", __name__)


def _best_submission(scenario_id: int, user_id: int):
    return (
        Submission.query.filter_by(scenario_id=scenario_id, user_id=user_id)
        .order_by(Submission.passed.desc(), Submission.score.desc(), Submission.created_at.desc())
        .first()
    )


def _serialize_scenario(scenario: Scenario, user_id: int, with_history: bool = False) -> dict:
    best = _best_submission(scenario.id, user_id)
    attempts = Submission.query.filter_by(
        scenario_id=scenario.id,
        user_id=user_id,
    ).count()
    submissions = (
        Submission.query.filter_by(scenario_id=scenario.id, user_id=user_id)
        .order_by(Submission.created_at.desc())
        .limit(5)
        .all()
        if with_history
        else []
    )
    last_submission = submissions[0] if submissions else None

    # Решённая попытка должна оставаться доступной, даже если после неё было
    # больше пяти неудачных: именно из неё вкладка «Мои результаты» показывает
    # сохранённое решение.
    if (
        with_history
        and best is not None
        and best.passed
        and all(item.id != best.id for item in submissions)
    ):
        submissions = sorted(
            [best, *submissions],
            key=lambda item: item.created_at,
            reverse=True,
        )

    data = scenario.to_dict()
    data.update(
        {
            "solved": bool(best and best.passed),
            "best_score": best.score if best else 0,
            "attempts": attempts,
            "last_submission": last_submission.to_dict() if last_submission else None,
            "submissions": [item.to_dict() for item in submissions],
        }
    )
    return data


@scenarios_bp.get("/scenarios")
@jwt_required()
def list_scenarios():
    scenarios = (
        Scenario.query.filter_by(is_active=True).order_by(Scenario.order_index, Scenario.id).all()
    )
    return jsonify(scenarios=[_serialize_scenario(item, current_user.id) for item in scenarios])


@scenarios_bp.get("/scenarios/<slug>")
@jwt_required()
def get_scenario(slug: str):
    scenario = Scenario.query.filter_by(slug=slug, is_active=True).first()
    if scenario is None:
        return jsonify(message="Сценарий не найден", code="scenario_not_found"), 404

    return jsonify(scenario=_serialize_scenario(scenario, current_user.id, with_history=True))


@scenarios_bp.post("/scenarios/<slug>/check")
@jwt_required()
def check_scenario(slug: str):
    scenario = Scenario.query.filter_by(slug=slug, is_active=True).first()
    if scenario is None:
        return jsonify(message="Сценарий не найден", code="scenario_not_found"), 404

    user_id = current_user.id
    try:
        passed, output = sandbox_service.run_check(user_id, scenario.check_script)
    except sandbox_service.SandboxNotRunning as exc:
        return jsonify(message=str(exc), code="sandbox_not_running"), 409
    except sandbox_service.SandboxUnavailable as exc:
        return jsonify(message=str(exc), code="sandbox_unavailable"), 503

    sessions.touch(user_id)

    output = (output or "")[:8000]
    answer = sandbox_service.read_answer(user_id, scenario.check_script)
    submission = Submission(
        user_id=user_id,
        scenario_id=scenario.id,
        passed=passed,
        score=scenario.points if passed else 0,
        output=output,
        answer=answer,
    )
    db.session.add(submission)
    db.session.commit()

    return jsonify(
        passed=passed,
        score=submission.score,
        output=output,
        submission=submission.to_dict(),
        scenario=_serialize_scenario(scenario, user_id, with_history=True),
    )
