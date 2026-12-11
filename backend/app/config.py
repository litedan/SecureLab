import os
from datetime import timedelta


def _as_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _csv(value: str | None, default: str) -> list[str]:
    return [item.strip() for item in (value or default).split(",") if item.strip()]


class Config:
    """Конфигурация приложения. Значения читаются из переменных окружения."""

    SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-change-me")

    # Без DATABASE_URL используется SQLite — удобно для локальной разработки.
    SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL", "sqlite:///securelab.db")
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True, "pool_recycle": 280}
    AUTO_CREATE_DB = _as_bool(os.getenv("AUTO_CREATE_DB"), True)

    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "dev-jwt-secret-change-me-min-32-bytes")
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(minutes=int(os.getenv("JWT_ACCESS_TOKEN_MINUTES", "15")))
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(days=int(os.getenv("JWT_REFRESH_TOKEN_DAYS", "7")))
    JWT_ERROR_MESSAGE_KEY = "message"

    # Браузер получает токены в httpOnly-cookie; заголовок Authorization
    # оставлен для API-клиентов и автотестов.
    JWT_TOKEN_LOCATION = ["headers", "cookies"]
    JWT_ACCESS_COOKIE_NAME = "securelab_access"
    JWT_REFRESH_COOKIE_NAME = "securelab_refresh"
    JWT_ACCESS_COOKIE_PATH = "/"
    JWT_REFRESH_COOKIE_PATH = "/api/auth"
    JWT_COOKIE_SECURE = _as_bool(os.getenv("JWT_COOKIE_SECURE"), False)
    JWT_COOKIE_SAMESITE = os.getenv("JWT_COOKIE_SAMESITE", "Lax")
    JWT_SESSION_COOKIE = False
    # Несекретный маркер наличия сессии: позволяет фронтенду не делать
    # заведомо неуспешный запрос /auth/me у анонимного посетителя.
    SESSION_HINT_COOKIE_NAME = "securelab_session"
    # Для MVP CSRF-защита cookie выключена: приложение same-origin за Nginx,
    # а API принимает только application/json. В production включите CSRF.
    JWT_COOKIE_CSRF_PROTECT = False

    CORS_ORIGINS = _csv(
        os.getenv("CORS_ORIGINS"),
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:8080,http://127.0.0.1:8080",
    )

    # --- Профиль ---
    AVATAR_MAX_BYTES = int(os.getenv("AVATAR_MAX_BYTES", str(4 * 1024 * 1024)))

    # --- Песочница ---
    SANDBOX_IMAGE = os.getenv("SANDBOX_IMAGE", "securelab/sandbox:latest")
    SANDBOX_MEMORY_LIMIT = os.getenv("SANDBOX_MEMORY_LIMIT", "256m")
    SANDBOX_CPU_LIMIT = os.getenv("SANDBOX_CPU_LIMIT", "0.5")
    TERMINAL_TOKEN_SECONDS = int(os.getenv("TERMINAL_TOKEN_SECONDS", "60"))
    SANDBOX_IDLE_TIMEOUT_SECONDS = int(
        os.getenv("SANDBOX_IDLE_TIMEOUT_SECONDS", "1800")
    )
    SANDBOX_JANITOR_INTERVAL_SECONDS = int(
        os.getenv("SANDBOX_JANITOR_INTERVAL_SECONDS", "60")
    )
    SANDBOX_JANITOR_ENABLED = _as_bool(
        os.getenv("SANDBOX_JANITOR_ENABLED"), True
    )

    # Первый администратор, создаваемый командой `flask init-db`.
    ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "")
    ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "")
    ADMIN_FULL_NAME = os.getenv("ADMIN_FULL_NAME", "Администратор")
