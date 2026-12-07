from functools import wraps

from flask_jwt_extended import current_user, verify_jwt_in_request


def role_required(*roles: str):
    """Проверяет JWT и роль текущего пользователя.

    Пример: @role_required("admin") для админских эндпоинтов.
    """

    def decorator(view):
        @wraps(view)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()
            if current_user is None or current_user.role not in roles:
                return {"message": "Недостаточно прав", "code": "forbidden"}, 403
            return view(*args, **kwargs)

        return wrapper

    return decorator
