"""Админские эндпоинты: статистика, пользователи, сценарии и песочницы."""

import re

from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import current_user
from sqlalchemy import func, or_

from ..extensions import db
from ..models import SandboxSession, Scenario, Submission, User
from ..services import janitor
from ..services import sandbox as sandbox_service
from ..services import sessions
from ..utils.decorators import role_required

admin_bp = Blueprint("admin", __name__)

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
ROLES = {"student", "admin"}


def _json() -> dict:
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def _error(message: str, code: str, status: int, **extra):
    payload = {"message": message, "code": code}
    payload.update(extra)
    return jsonify(payload), status


def _scenario_admin_dict(scenario: Scenario) -> dict:
    data = scenario.to_dict()
    attempts = Submission.query.filter_by(scenario_id=scenario.id).count()
    solved = (
        db.session.query(Submission.user_id)
        .filter_by(scenario_id=scenario.id, passed=True)
        .distinct()
        .count()
    )
    data.update(
        {
            "check_script": scenario.check_script,
            "order_index": scenario.order_index,
            "is_active": scenario.is_active,
            "created_at": (
                scenario.created_at.isoformat() if scenario.created_at else None
            ),
            "attempts": attempts,
            "solved": solved,
        }
    )
    return data


def _user_admin_dict(user: User) -> dict:
    attempts = Submission.query.filter_by(user_id=user.id).count()
    solved = (
        db.session.query(Submission.scenario_id)
        .filter_by(user_id=user.id, passed=True)
        .distinct()
        .count()
    )
    session = db.session.get(SandboxSession, user.id)
    data = user.to_dict()
    data.update(
        {
            "is_active": user.is_active,
            "attempts": attempts,
            "solved": solved,
            "sandbox": session.to_dict() if session is not None else None,
        }
    )
    return data


def _active_admin_count() -> int:
    return User.query.filter_by(role="admin", is_active=True).count()


# ---------------------------------------------------------------------------
# Обзор
# ---------------------------------------------------------------------------


@admin_bp.get("/stats")
@role_required("admin")
def admin_stats():
    recent_rows = (
        db.session.query(Submission, User.email, Scenario.title)
        .join(User, User.id == Submission.user_id)
        .join(Scenario, Scenario.id == Submission.scenario_id)
        .order_by(Submission.created_at.desc())
        .limit(8)
        .all()
    )
    recent = [
        {
            "id": submission.id,
            "user_email": email,
            "scenario_title": title,
            "passed": submission.passed,
            "score": submission.score,
            "created_at": (
                submission.created_at.isoformat()
                if submission.created_at
                else None
            ),
        }
        for submission, email, title in recent_rows
    ]

    return jsonify(
        stats={
            "users": {
                "total": User.query.count(),
                "students": User.query.filter_by(role="student").count(),
                "admins": User.query.filter_by(role="admin").count(),
                "active": User.query.filter_by(is_active=True).count(),
            },
            "scenarios": {
                "total": Scenario.query.count(),
                "active": Scenario.query.filter_by(is_active=True).count(),
            },
            "submissions": {
                "total": Submission.query.count(),
                "passed": Submission.query.filter_by(passed=True).count(),
            },
            "sandboxes": {
                "active_sessions": SandboxSession.query.filter(
                    SandboxSession.stopped_at.is_(None)
                ).count(),
                "idle_timeout_seconds": current_app.config[
                    "SANDBOX_IDLE_TIMEOUT_SECONDS"
                ],
                "janitor_interval_seconds": current_app.config[
                    "SANDBOX_JANITOR_INTERVAL_SECONDS"
                ],
                "janitor_enabled": current_app.config["SANDBOX_JANITOR_ENABLED"],
            },
            "recent_submissions": recent,
        }
    )


# ---------------------------------------------------------------------------
# Пользователи
# ---------------------------------------------------------------------------


@admin_bp.get("/users")
@role_required("admin")
def admin_users():
    query = User.query
    role = request.args.get("role")
    if role in ROLES:
        query = query.filter_by(role=role)

    search = (request.args.get("search") or "").strip()
    if search:
        pattern = f"%{search.lower()}%"
        query = query.filter(
            or_(
                func.lower(User.email).like(pattern),
                func.lower(User.full_name).like(pattern),
            )
        )

    users = query.order_by(User.created_at.desc(), User.id.desc()).all()
    return jsonify(users=[_user_admin_dict(user) for user in users])


@admin_bp.patch("/users/<int:user_id>")
@role_required("admin")
def admin_update_user(user_id: int):
    user = db.session.get(User, user_id)
    if user is None:
        return _error("Пользователь не найден", "user_not_found", 404)

    data = _json()
    fields: dict[str, str] = {}

    if "full_name" in data:
        full_name = str(data.get("full_name") or "").strip()
        if len(full_name) > 120:
            fields["full_name"] = "Имя не должно быть длиннее 120 символов"
        else:
            user.full_name = full_name or None

    new_role = user.role
    if "role" in data:
        new_role = str(data.get("role") or "").strip()
        if new_role not in ROLES:
            fields["role"] = "Роль должна быть student или admin"

    new_active = user.is_active
    if "is_active" in data:
        if not isinstance(data.get("is_active"), bool):
            fields["is_active"] = "Ожидается true или false"
        else:
            new_active = data["is_active"]

    if fields:
        return _error(
            "Проверьте правильность заполнения формы",
            "validation_error",
            422,
            fields=fields,
        )

    if user.id == current_user.id and (
        new_role != "admin" or new_active is False
    ):
        return _error(
            "Нельзя снять с себя роль администратора или отключить свой аккаунт",
            "self_protection",
            400,
        )

    loses_admin = user.role == "admin" and (
        new_role != "admin" or new_active is False
    )
    if loses_admin and _active_admin_count() <= 1:
        return _error(
            "Нельзя оставить систему без активного администратора",
            "last_admin",
            400,
        )

    user.role = new_role
    user.is_active = new_active
    db.session.commit()

    return jsonify(user=_user_admin_dict(user))


# ---------------------------------------------------------------------------
# Сценарии
# ---------------------------------------------------------------------------


@admin_bp.get("/scenarios")
@role_required("admin")
def admin_scenarios():
    scenarios = Scenario.query.order_by(Scenario.order_index, Scenario.id).all()
    return jsonify(scenarios=[_scenario_admin_dict(item) for item in scenarios])


def _apply_scenario_fields(
    scenario: Scenario,
    data: dict,
    *,
    require_core: bool,
) -> dict[str, str]:
    fields: dict[str, str] = {}

    text_rules = {
        "slug": (80, True),
        "title": (160, True),
        "summary": (400, True),
        "description": (None, True),
        "difficulty": (40, True),
        "category": (80, True),
        "target_host": (120, True),
        "check_script": (255, True),
    }
    for key, (max_len, required) in text_rules.items():
        if key not in data:
            if require_core and key in {"slug", "title", "summary", "description"}:
                fields[key] = "Обязательное поле"
            continue
        value = str(data.get(key) or "").strip()
        if required and not value:
            fields[key] = "Обязательное поле"
            continue
        if max_len is not None and len(value) > max_len:
            fields[key] = f"Не длиннее {max_len} символов"
            continue
        if key == "slug" and value and not SLUG_RE.fullmatch(value):
            fields[key] = "Только строчные латинские буквы, цифры и дефис"
            continue
        setattr(scenario, key, value)

    int_rules = {
        "estimated_minutes": (1, 600),
        "points": (0, 10000),
        "order_index": (0, 10000),
    }
    for key, (minimum, maximum) in int_rules.items():
        if key not in data:
            continue
        try:
            value = int(data[key])
        except (TypeError, ValueError):
            fields[key] = "Ожидается целое число"
            continue
        if value < minimum or value > maximum:
            fields[key] = f"Допустимый диапазон: {minimum}–{maximum}"
            continue
        setattr(scenario, key, value)

    if "is_active" in data:
        if not isinstance(data["is_active"], bool):
            fields["is_active"] = "Ожидается true или false"
        else:
            scenario.is_active = data["is_active"]

    return fields


@admin_bp.post("/scenarios")
@role_required("admin")
def admin_create_scenario():
    data = _json()
    scenario = Scenario()

    # Значения по умолчанию для необязательных полей.
    scenario.difficulty = "Начальный"
    scenario.category = "Сеть"
    scenario.estimated_minutes = 10
    scenario.points = 100
    scenario.target_host = "target"
    scenario.check_script = "/opt/securelab/check.sh"
    scenario.order_index = 0
    scenario.is_active = True

    fields = _apply_scenario_fields(scenario, data, require_core=True)
    if not fields and Scenario.query.filter_by(slug=scenario.slug).first():
        fields["slug"] = "Сценарий с таким slug уже существует"

    if fields:
        return _error(
            "Проверьте правильность заполнения формы",
            "validation_error",
            422,
            fields=fields,
        )

    db.session.add(scenario)
    db.session.commit()
    return jsonify(scenario=_scenario_admin_dict(scenario)), 201


@admin_bp.patch("/scenarios/<int:scenario_id>")
@role_required("admin")
def admin_update_scenario(scenario_id: int):
    scenario = db.session.get(Scenario, scenario_id)
    if scenario is None:
        return _error("Сценарий не найден", "scenario_not_found", 404)

    data = _json()

    candidate_slug = str(data.get("slug") or "").strip()
    if (
        candidate_slug
        and candidate_slug != scenario.slug
        and Scenario.query.filter_by(slug=candidate_slug).first()
    ):
        return _error(
            "Проверьте правильность заполнения формы",
            "validation_error",
            422,
            fields={"slug": "Сценарий с таким slug уже существует"},
        )

    fields = _apply_scenario_fields(scenario, data, require_core=False)

    if fields:
        return _error(
            "Проверьте правильность заполнения формы",
            "validation_error",
            422,
            fields=fields,
        )

    db.session.commit()
    return jsonify(scenario=_scenario_admin_dict(scenario))


@admin_bp.delete("/scenarios/<int:scenario_id>")
@role_required("admin")
def admin_delete_scenario(scenario_id: int):
    scenario = db.session.get(Scenario, scenario_id)
    if scenario is None:
        return _error("Сценарий не найден", "scenario_not_found", 404)

    db.session.delete(scenario)
    db.session.commit()
    return "", 204


# ---------------------------------------------------------------------------
# Песочницы
# ---------------------------------------------------------------------------


@admin_bp.get("/sandboxes")
@role_required("admin")
def admin_sandboxes():
    try:
        containers = sandbox_service.list_sandbox_containers()
        docker_unavailable = None
    except sandbox_service.SandboxUnavailable as exc:
        containers = []
        docker_unavailable = str(exc)

    containers_by_user: dict[int, dict] = {}
    for container in containers:
        owner_id = container.get("user_id")
        if owner_id is not None and owner_id not in containers_by_user:
            containers_by_user[owner_id] = container

    active_by_user = {item.user_id: item for item in sessions.active_sessions()}
    user_ids = set(active_by_user) | set(containers_by_user)
    users = {
        user.id: user
        for user in User.query.filter(User.id.in_(user_ids)).all()
    } if user_ids else {}

    rows = []
    for user_id in sorted(user_ids):
        session = active_by_user.get(user_id)
        container = containers_by_user.get(user_id)
        user = users.get(user_id)
        rows.append(
            {
                "user_id": user_id,
                "user": user.to_dict() if user is not None else None,
                "session": session.to_dict() if session is not None else None,
                "container": container,
                "status": container["status"] if container else "stopped",
            }
        )

    return jsonify(sandboxes=rows, docker_unavailable=docker_unavailable)


@admin_bp.post("/sandboxes/<int:user_id>/stop")
@role_required("admin")
def admin_stop_sandbox(user_id: int):
    user = db.session.get(User, user_id)
    if user is None:
        return _error("Пользователь не найден", "user_not_found", 404)

    sandbox_service.cleanup_user(user_id)
    sessions.mark_stopped(user_id)
    return "", 204


@admin_bp.post("/sandboxes/cleanup")
@role_required("admin")
def admin_cleanup_sandboxes():
    data = _json()
    force = bool(data.get("force"))
    result = janitor.cleanup_idle_sandboxes(force=force)
    return jsonify(result)
