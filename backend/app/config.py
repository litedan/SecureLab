import os
from datetime import timedelta


def _as_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _csv(value: str | None, default: str) -> list[str]:
    return [item.strip() for item in (value or default).split(",") if item.strip()]


# Значения из примеров/документации: с ними приложение отказывается стартовать,
# пока явно не включён режим локальной разработки ALLOW_INSECURE_DEFAULTS.
INSECURE_SECRET_KEYS = {
    "dev-secret-change-me",
    "dev-jwt-secret-change-me-min-32-bytes",
}
INSECURE_ADMIN_PASSWORDS = {"Admin12345"}


def _database_url() -> str:
    return os.getenv("DATABASE_URL", "sqlite:///securelab.db")


def _engine_options(database_url: str) -> dict:
    options: dict = {"pool_pre_ping": True, "pool_recycle": 280}
    if database_url.startswith("postgresql"):
        # Потоки Gunicorn (64 на воркер) делят один пул: запас под конкурентные
        # запросы и WebSocket-обновления активности.
        options.update({"pool_size": 20, "max_overflow": 20})
    return options


def validate_security_config(config) -> None:
    """Не даёт запуститься с известными секретами по умолчанию."""
    if config.get("TESTING") or config.get("ALLOW_INSECURE_DEFAULTS"):
        return

    insecure = []
    secret_key = config.get("SECRET_KEY")
    if not secret_key or secret_key in INSECURE_SECRET_KEYS:
        insecure.append("SECRET_KEY")
    jwt_secret_key = config.get("JWT_SECRET_KEY")
    if not jwt_secret_key or jwt_secret_key in INSECURE_SECRET_KEYS:
        insecure.append("JWT_SECRET_KEY")
    admin_password = config.get("ADMIN_PASSWORD")
    if admin_password and admin_password in INSECURE_ADMIN_PASSWORDS:
        insecure.append("ADMIN_PASSWORD")

    if insecure:
        raise RuntimeError(
            "Небезопасная конфигурация: задайте собственные значения для "
            + ", ".join(insecure)
            + ". Для локальной разработки допускается явный флаг "
            "ALLOW_INSECURE_DEFAULTS=true."
        )


class Config:
    """Конфигурация приложения. Значения читаются из переменных окружения."""

    # Явное разрешение запуска с dev-секретами (только для локальной разработки).
    ALLOW_INSECURE_DEFAULTS = _as_bool(os.getenv("ALLOW_INSECURE_DEFAULTS"), False)

    SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-change-me")

    # Без DATABASE_URL используется SQLite — удобно для локальной разработки.
    SQLALCHEMY_DATABASE_URI = _database_url()
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = _engine_options(SQLALCHEMY_DATABASE_URI)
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
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080,http://127.0.0.1:8080",
    )

    # --- Профиль ---
    AVATAR_MAX_BYTES = int(os.getenv("AVATAR_MAX_BYTES", str(4 * 1024 * 1024)))

    # --- Песочница ---
    SANDBOX_IMAGE = os.getenv("SANDBOX_IMAGE", "securelab/sandbox:latest")
    TARGET_IMAGE = os.getenv("TARGET_IMAGE", "securelab/target:latest")
    SANDBOX_MEMORY_LIMIT = os.getenv("SANDBOX_MEMORY_LIMIT", "256m")
    SANDBOX_CPU_LIMIT = os.getenv("SANDBOX_CPU_LIMIT", "0.5")
    TERMINAL_TOKEN_SECONDS = int(os.getenv("TERMINAL_TOKEN_SECONDS", "60"))
    TERMINAL_COOKIE_NAME = "securelab_terminal"
    SANDBOX_IDLE_TIMEOUT_SECONDS = int(os.getenv("SANDBOX_IDLE_TIMEOUT_SECONDS", "1800"))
    SANDBOX_JANITOR_INTERVAL_SECONDS = int(os.getenv("SANDBOX_JANITOR_INTERVAL_SECONDS", "60"))
    SANDBOX_JANITOR_ENABLED = _as_bool(os.getenv("SANDBOX_JANITOR_ENABLED"), True)
    SANDBOX_METRICS_INTERVAL_SECONDS = float(os.getenv("SANDBOX_METRICS_INTERVAL_SECONDS", "2"))
    SANDBOX_METRICS_ENABLED = _as_bool(os.getenv("SANDBOX_METRICS_ENABLED"), True)

    # Первый администратор, создаваемый командой `flask init-db`.
    ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "")
    ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "")
    ADMIN_FULL_NAME = os.getenv("ADMIN_FULL_NAME", "Администратор")
