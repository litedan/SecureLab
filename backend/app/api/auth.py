from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import (
    create_access_token,
    create_refresh_token,
    current_user,
    decode_token,
    get_jwt,
    jwt_required,
    set_access_cookies,
    set_refresh_cookies,
    unset_jwt_cookies,
)
from sqlalchemy.exc import IntegrityError

from ..extensions import db
from ..models import TokenBlocklist, User
from ..utils.validation import (
    normalize_email,
    validate_password,
    validate_registration_email,
)

auth_bp = Blueprint("auth", __name__)


def _json() -> dict:
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def _request_token(cookie_name: str) -> str:
    """Достаёт access-токен из Authorization-заголовка или cookie."""
    header = request.headers.get("Authorization", "").strip()
    if header:
        parts = header.split()
        if len(parts) == 2 and parts[0].lower() == "bearer":
            return parts[1]
    return request.cookies.get(cookie_name) or ""


def _revoke_token(jti: str | None, token_type: str) -> None:
    if not jti:
        return
    exists = db.session.query(TokenBlocklist.id).filter_by(jti=jti).first()
    if not exists:
        db.session.add(TokenBlocklist(jti=jti, token_type=token_type))


def _session_hint(response, *, delete: bool = False) -> None:
    """Ставит/удаляет несекретный cookie-маркер наличия сессии.

    Маркер не содержит токенов и не даёт доступа к API. Он нужен только
    браузерному клиенту, чтобы не вызывать /auth/me у анонимного посетителя.
    """
    name = current_app.config["SESSION_HINT_COOKIE_NAME"]
    options = {
        "path": "/",
        "httponly": False,
        "samesite": current_app.config["JWT_COOKIE_SAMESITE"],
        "secure": current_app.config["JWT_COOKIE_SECURE"],
    }
    if delete:
        response.delete_cookie(name, **options)
        return
    response.set_cookie(
        name,
        "1",
        max_age=int(current_app.config["JWT_REFRESH_TOKEN_EXPIRES"].total_seconds()),
        **options,
    )


def _auth_response(user: User, status: int = 200):
    """Выдаёт пользователю пару JWT в httpOnly-cookie.

    В теле ответа токенов нет: браузерный JavaScript не должен иметь
    возможности прочитать их (защита от XSS-кражи сессии).
    """
    claims = {"role": user.role, "email": user.email}
    access_token = create_access_token(identity=str(user.id), additional_claims=claims)
    refresh_token = create_refresh_token(
        identity=str(user.id),
        additional_claims={"role": user.role},
    )

    response = jsonify(
        user=user.to_dict(),
        expires_in=int(current_app.config["JWT_ACCESS_TOKEN_EXPIRES"].total_seconds()),
    )
    set_access_cookies(response, access_token)
    set_refresh_cookies(response, refresh_token)
    _session_hint(response)
    return response, status


@auth_bp.post("/register")
def register():
    data = _json()
    email, email_error = validate_registration_email(data.get("email"))
    password = str(data.get("password") or "")
    password_error = validate_password(password)
    full_name = str(data.get("full_name") or "").strip()

    fields = {}
    if email_error:
        fields["email"] = email_error
    if password_error:
        fields["password"] = password_error
    if len(full_name) > 120:
        fields["full_name"] = "Имя не должно быть длиннее 120 символов"

    if fields:
        return (
            jsonify(
                message="Проверьте правильность заполнения формы",
                code="validation_error",
                fields=fields,
            ),
            422,
        )

    if User.query.filter_by(email=email).first():
        return (
            jsonify(
                message="Пользователь с таким email уже зарегистрирован",
                code="email_taken",
            ),
            409,
        )

    user = User(email=email, full_name=full_name or None, role="student")
    user.set_password(password)
    db.session.add(user)

    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return (
            jsonify(
                message="Пользователь с таким email уже зарегистрирован",
                code="email_taken",
            ),
            409,
        )

    return _auth_response(user, status=201)


@auth_bp.post("/login")
def login():
    data = _json()
    email = normalize_email(data.get("email"))
    password = str(data.get("password") or "")

    if not email or not password:
        return (
            jsonify(message="Введите email и пароль", code="validation_error"),
            422,
        )

    user = User.query.filter_by(email=email).first()
    if user is None or not user.check_password(password):
        return (
            jsonify(message="Неверный email или пароль", code="invalid_credentials"),
            401,
        )

    if not user.is_active:
        return (
            jsonify(message="Учётная запись отключена", code="account_disabled"),
            403,
        )

    return _auth_response(user)


@auth_bp.post("/refresh")
@jwt_required(refresh=True)
def refresh():
    user = current_user
    if user is None or not user.is_active:
        return (
            jsonify(message="Учётная запись недоступна", code="user_unavailable"),
            401,
        )

    # Ротация: старый refresh-токен больше нельзя использовать.
    _revoke_token(get_jwt().get("jti"), "refresh")
    db.session.commit()

    return _auth_response(user)


@auth_bp.post("/logout")
def logout():
    # Logout не должен зависеть от срока жизни access-токена: браузер может
    # прислать отсутствующий/просроченный access и валидный refresh-cookie.
    access_token = _request_token(current_app.config["JWT_ACCESS_COOKIE_NAME"])
    if access_token:
        try:
            payload = decode_token(access_token, allow_expired=True)
        except Exception:
            payload = None
        if payload and payload.get("type") == "access":
            _revoke_token(payload.get("jti"), "access")

    terminal_token = request.cookies.get(current_app.config["TERMINAL_COOKIE_NAME"])
    if terminal_token:
        try:
            terminal_payload = decode_token(terminal_token, allow_expired=True)
        except Exception:
            terminal_payload = None
        if terminal_payload and terminal_payload.get("scope") == "terminal":
            _revoke_token(terminal_payload.get("jti"), "access")

    refresh_candidates = []
    cookie_refresh = request.cookies.get(current_app.config["JWT_REFRESH_COOKIE_NAME"])
    if cookie_refresh:
        refresh_candidates.append(cookie_refresh)

    body_refresh = str(_json().get("refresh_token") or "").strip()
    if body_refresh:
        refresh_candidates.append(body_refresh)

    for refresh_token in refresh_candidates:
        try:
            decoded = decode_token(refresh_token, allow_expired=True)
        except Exception:
            # Невалидный refresh-токен игнорируем: cookie всё равно удалим.
            continue
        if decoded.get("type") == "refresh":
            _revoke_token(decoded.get("jti"), "refresh")

    db.session.commit()

    response = current_app.response_class(status=204)
    unset_jwt_cookies(response)
    response.delete_cookie(
        current_app.config["TERMINAL_COOKIE_NAME"],
        path="/ws/terminal",
    )
    _session_hint(response, delete=True)
    return response


@auth_bp.get("/me")
@jwt_required()
def me():
    return jsonify(user=current_user.to_dict())
