import re
from pathlib import Path

import pytest

from app.config import Config, _engine_options, validate_security_config

ROOT = Path(__file__).resolve().parents[2]


def test_security_config_rejects_known_defaults():
    config = {
        "TESTING": False,
        "ALLOW_INSECURE_DEFAULTS": False,
        "SECRET_KEY": "dev-secret-change-me",
        "JWT_SECRET_KEY": "dev-jwt-secret-change-me-min-32-bytes",
        "ADMIN_PASSWORD": "Admin12345",
    }

    with pytest.raises(RuntimeError) as exc_info:
        validate_security_config(config)

    message = str(exc_info.value)
    assert "SECRET_KEY" in message
    assert "JWT_SECRET_KEY" in message
    assert "ADMIN_PASSWORD" in message


def test_security_config_accepts_explicit_dev_flag_and_strong_values():
    weak = {
        "TESTING": False,
        "ALLOW_INSECURE_DEFAULTS": False,
        "SECRET_KEY": "dev-secret-change-me",
        "JWT_SECRET_KEY": "dev-jwt-secret-change-me-min-32-bytes",
        "ADMIN_PASSWORD": "Admin12345",
    }
    validate_security_config({**weak, "ALLOW_INSECURE_DEFAULTS": True})
    validate_security_config({**weak, "TESTING": True})
    validate_security_config(
        {
            "TESTING": False,
            "ALLOW_INSECURE_DEFAULTS": False,
            "SECRET_KEY": "s" * 48,
            "JWT_SECRET_KEY": "j" * 48,
            "ADMIN_PASSWORD": "VeryStrongPass1!",
        }
    )


def test_create_app_refuses_insecure_config(tmp_path):
    from app import create_app

    class InsecureConfig(Config):
        TESTING = False
        ALLOW_INSECURE_DEFAULTS = False
        SECRET_KEY = "dev-secret-change-me"
        JWT_SECRET_KEY = "dev-jwt-secret-change-me-min-32-bytes"
        ADMIN_PASSWORD = "Admin12345"
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{tmp_path / 'insecure.db'}"
        AUTO_CREATE_DB = False
        SANDBOX_JANITOR_ENABLED = False

    with pytest.raises(RuntimeError, match="ALLOW_INSECURE_DEFAULTS"):
        create_app(InsecureConfig)


def test_compose_has_no_default_secrets():
    compose = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")

    for key in ("SECRET_KEY", "JWT_SECRET_KEY", "ADMIN_PASSWORD"):
        assert f"{key}: ${{{key}:?" in compose
    assert "dev-secret-change-me" not in compose
    assert "dev-jwt-secret-change-me" not in compose
    assert "Admin12345" not in compose
    assert "TARGET_IMAGE" in compose


def test_env_example_has_no_default_secrets_and_documents_target_image():
    env_example = (ROOT / ".env.example").read_text(encoding="utf-8")
    lines = env_example.splitlines()

    assert "ALLOW_INSECURE_DEFAULTS=false" in lines
    assert "SECRET_KEY=" in lines
    assert "JWT_SECRET_KEY=" in lines
    assert "ADMIN_PASSWORD=" in lines
    assert "dev-secret-change-me" not in env_example
    assert "dev-jwt-secret-change-me" not in env_example
    assert "Admin12345" not in env_example
    assert "TARGET_IMAGE=securelab/target:latest" in lines
    assert "GUNICORN_THREADS=64" in lines


def test_postgres_pool_sized_for_websocket_threads():
    options = _engine_options("postgresql+psycopg2://user:pass@db/securelab")

    assert options["pool_size"] == 20
    assert options["max_overflow"] == 20
    assert "pool_size" not in _engine_options("sqlite:///securelab.db")


def test_nginx_avatar_limit_matches_backend_limit():
    for path in (
        ROOT / "frontend" / "nginx.conf",
        ROOT / "nginx" / "nginx.conf",
    ):
        text = path.read_text(encoding="utf-8")
        match = re.search(r"client_max_body_size\s+(\d+)m;", text)
        assert match, f"client_max_body_size не найден в {path}"
        assert "client_max_body_size 5m;" in text
        assert int(match.group(1)) * 1024 * 1024 >= Config.AVATAR_MAX_BYTES
