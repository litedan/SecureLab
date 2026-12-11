"""Личный кабинет: сводная статистика студента и последние попытки."""

from flask import Blueprint, Response, current_app, jsonify, request
from flask_jwt_extended import current_user, jwt_required

from ..extensions import db
from ..models import Scenario, Submission, UserAvatar
from ..services import sandbox as sandbox_service
from ..utils.validation import validate_password

profile_bp = Blueprint("profile", __name__)

IMAGE_SIGNATURES = (
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"GIF87a", "image/gif"),
    (b"GIF89a", "image/gif"),
)


def _detect_image(data: bytes) -> str | None:
    for signature, mime_type in IMAGE_SIGNATURES:
        if data.startswith(signature):
            return mime_type
    if len(data) > 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None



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


@profile_bp.patch("/profile")
@jwt_required()
def update_profile():
    data = request.get_json(silent=True)
    data = data if isinstance(data, dict) else {}

    full_name = str(data.get("full_name") or "").strip()
    if len(full_name) > 120:
        return (
            jsonify(
                message="Проверьте правильность заполнения формы",
                code="validation_error",
                fields={"full_name": "Имя не должно быть длиннее 120 символов"},
            ),
            422,
        )

    current_user.full_name = full_name or None
    db.session.commit()

    return jsonify(message="Профиль обновлён", user=current_user.to_dict())


@profile_bp.post("/profile/password")
@jwt_required()
def change_password():
    data = request.get_json(silent=True)
    data = data if isinstance(data, dict) else {}

    current_password = str(data.get("current_password") or "")
    new_password = str(data.get("new_password") or "")

    fields = {}
    if not current_user.check_password(current_password):
        fields["current_password"] = "Неверный текущий пароль"

    password_error = validate_password(new_password)
    if password_error:
        fields["new_password"] = password_error
    elif new_password == current_password:
        fields["new_password"] = "Новый пароль должен отличаться от текущего"

    if fields:
        return (
            jsonify(
                message="Проверьте правильность заполнения формы",
                code="validation_error",
                fields=fields,
            ),
            422,
        )

    current_user.set_password(new_password)
    db.session.commit()

    return jsonify(message="Пароль обновлён", user=current_user.to_dict())


@profile_bp.post("/profile/avatar")
@jwt_required()
def upload_avatar():
    file = request.files.get("avatar")
    if file is None or not file.filename:
        return (
            jsonify(
                message="Выберите изображение для аватара",
                code="avatar_required",
            ),
            422,
        )

    max_bytes = current_app.config["AVATAR_MAX_BYTES"]
    data = file.read(max_bytes + 1)
    if not data:
        return (
            jsonify(message="Файл пустой", code="avatar_empty"),
            422,
        )
    if len(data) > max_bytes:
        return (
            jsonify(
                message=f"Аватар должен быть не больше {max_bytes // (1024 * 1024)} МБ",
                code="avatar_too_large",
            ),
            413,
        )

    mime_type = _detect_image(data)
    if mime_type is None:
        return (
            jsonify(
                message="Поддерживаются PNG, JPEG, GIF и WebP",
                code="avatar_type_invalid",
            ),
            422,
        )

    avatar = current_user.avatar
    if avatar is None:
        avatar = UserAvatar(user_id=current_user.id)
        db.session.add(avatar)

    avatar.mime_type = mime_type
    avatar.data = data
    db.session.commit()

    return jsonify(message="Аватар обновлён", user=current_user.to_dict())


@profile_bp.delete("/profile/avatar")
@jwt_required()
def delete_avatar():
    avatar = current_user.avatar
    if avatar is not None:
        db.session.delete(avatar)
        db.session.commit()

    return jsonify(message="Аватар удалён", user=current_user.to_dict())


@profile_bp.get("/profile/avatar/<int:user_id>")
@jwt_required()
def get_avatar(user_id: int):
    avatar = db.session.get(UserAvatar, user_id)
    if avatar is None:
        return jsonify(message="Аватар не найден", code="avatar_not_found"), 404

    response = Response(avatar.data, mimetype=avatar.mime_type)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response
