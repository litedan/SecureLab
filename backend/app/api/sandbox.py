from datetime import timedelta

from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import create_access_token, current_user, jwt_required

from ..services import metrics, sessions
from ..services import sandbox as sandbox_service

sandbox_bp = Blueprint("sandbox", __name__)


@sandbox_bp.get("/sandbox")
@jwt_required()
def sandbox_status():
    return jsonify(sandbox=sandbox_service.get_status(current_user.id))


@sandbox_bp.post("/sandbox/start")
@jwt_required()
def sandbox_start():
    try:
        status = sandbox_service.start_sandbox(current_user.id)
    except sandbox_service.SandboxBusy as exc:
        return jsonify(message=str(exc), code="sandbox_busy"), 409
    metrics.clear(current_user.id)
    sessions.touch(
        current_user.id,
        sandbox_name=f"securelab-sandbox-{current_user.id}",
    )
    return jsonify(sandbox=status), 201


@sandbox_bp.post("/sandbox/stop")
@jwt_required()
def sandbox_stop():
    try:
        sandbox_service.stop_sandbox(current_user.id)
    except sandbox_service.SandboxBusy as exc:
        return jsonify(message=str(exc), code="sandbox_busy"), 409
    metrics.clear(current_user.id)
    sessions.mark_stopped(current_user.id)
    response = current_app.response_class(status=204)
    response.delete_cookie(
        current_app.config["TERMINAL_COOKIE_NAME"],
        path="/ws/terminal",
    )
    return response


@sandbox_bp.get("/sandbox/metrics")
@jwt_required()
def sandbox_metrics():
    user_id = current_user.id
    slug = (request.args.get("slug") or "").strip() or None
    return jsonify(
        samples=metrics.get_samples(user_id),
        events=metrics.get_check_events(user_id, slug),
    )


@sandbox_bp.post("/sandbox/terminal-token")
@jwt_required()
def terminal_token():
    # Проверяем, что песочница действительно запущена.
    sandbox_service.get_running_container(current_user.id)
    sessions.touch(current_user.id)

    expires_in = current_app.config["TERMINAL_TOKEN_SECONDS"]
    token = create_access_token(
        identity=str(current_user.id),
        additional_claims={"scope": "terminal"},
        expires_delta=timedelta(seconds=expires_in),
    )
    # Тикет передаётся только в httpOnly-cookie с узким путём WebSocket:
    # он не попадает в URL, логи Nginx и JavaScript.
    response = jsonify(expires_in=expires_in)
    response.set_cookie(
        current_app.config["TERMINAL_COOKIE_NAME"],
        token,
        max_age=expires_in,
        path="/ws/terminal",
        httponly=True,
        secure=current_app.config["JWT_COOKIE_SECURE"],
        samesite=current_app.config["JWT_COOKIE_SAMESITE"],
    )
    return response
