from .extensions import db
from .models import TokenBlocklist, User


def register_jwt_callbacks(jwt) -> None:
    """Колбэки Flask-JWT-Extended: единый формат ошибок и blocklist."""

    @jwt.token_in_blocklist_loader
    def is_token_revoked(_jwt_header, jwt_payload) -> bool:
        jti = jwt_payload.get("jti")
        if not jti:
            return False
        return db.session.query(TokenBlocklist.id).filter_by(jti=jti).first() is not None

    @jwt.user_lookup_loader
    def load_user(_jwt_header, jwt_payload):
        identity = jwt_payload.get("sub")
        try:
            user_id = int(identity)
        except (TypeError, ValueError):
            return None
        return db.session.get(User, user_id)

    @jwt.user_lookup_error_loader
    def user_lookup_error(_jwt_header, _jwt_payload):
        return {"message": "Пользователь не найден", "code": "user_not_found"}, 401

    @jwt.expired_token_loader
    def expired_token(_jwt_header, _jwt_payload):
        return {"message": "Срок действия токена истёк", "code": "token_expired"}, 401

    @jwt.invalid_token_loader
    def invalid_token(reason):
        return {
            "message": "Некорректный токен авторизации",
            "code": "token_invalid",
            "reason": reason,
        }, 401

    @jwt.unauthorized_loader
    def missing_token(reason):
        return {
            "message": "Требуется авторизация",
            "code": "token_missing",
            "reason": reason,
        }, 401

    @jwt.revoked_token_loader
    def revoked_token(_jwt_header, _jwt_payload):
        return {"message": "Токен был отозван", "code": "token_revoked"}, 401

    @jwt.token_verification_loader
    def verify_token(_jwt_header, jwt_payload):
        # Терминальный тикет (scope=terminal) действует только на /ws/terminal,
        # где проверяется вручную. На обычных API-эндпоинтах он запрещён.
        return jwt_payload.get("scope") != "terminal"

    @jwt.token_verification_failed_loader
    def token_verification_failed(_jwt_header, _jwt_payload):
        return {
            "message": "Этот токен нельзя использовать для данного запроса",
            "code": "token_scope_invalid",
        }, 401

    @jwt.needs_fresh_token_loader
    def fresh_token_required(_jwt_header, _jwt_payload):
        return {"message": "Требуется повторный вход", "code": "fresh_token_required"}, 401
