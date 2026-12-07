import re

from email_validator import EmailNotValidError, validate_email

PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128
EMAIL_MAX_LENGTH = 255

_LETTER_RE = re.compile(r"[A-Za-zА-Яа-яЁё]")
_DIGIT_RE = re.compile(r"\d")


def normalize_email(raw) -> str:
    if raw is None:
        return ""
    return str(raw).strip().lower()


def validate_registration_email(raw) -> tuple[str | None, str | None]:
    """Возвращает (нормализованный email, текст ошибки)."""
    email = normalize_email(raw)
    if not email:
        return None, "Введите email"
    if len(email) > EMAIL_MAX_LENGTH:
        return None, "Email слишком длинный"

    try:
        normalized = validate_email(email, check_deliverability=False).normalized
    except EmailNotValidError:
        return None, "Введите корректный email"

    return normalized.lower(), None


def validate_password(password: str | None) -> str | None:
    password = password or ""

    if not password:
        return "Введите пароль"
    if len(password) < PASSWORD_MIN_LENGTH:
        return f"Пароль должен содержать минимум {PASSWORD_MIN_LENGTH} символов"
    if len(password) > PASSWORD_MAX_LENGTH:
        return f"Пароль слишком длинный (максимум {PASSWORD_MAX_LENGTH} символов)"
    if not _LETTER_RE.search(password):
        return "Пароль должен содержать хотя бы одну букву"
    if not _DIGIT_RE.search(password):
        return "Пароль должен содержать хотя бы одну цифру"

    return None
