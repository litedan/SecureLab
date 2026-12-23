import os

from flask import Flask
from sqlalchemy import inspect, text

from .api import api_bp
from .api.admin import admin_bp
from .api.auth import auth_bp
from .api.profile import profile_bp
from .api.sandbox import sandbox_bp
from .api.scenarios import scenarios_bp
from .cli import register_cli
from .config import Config, validate_security_config
from .errors import register_error_handlers
from .extensions import cors, db, jwt, sock
from .jwt_callbacks import register_jwt_callbacks
from .services.janitor import start_janitor
from .services.metrics import start_collector
from .ws.terminal import register_terminal_routes


def _sync_schema() -> None:
    """Добавляет новые колонки в уже существующую БД (MVP без Alembic).

    db.create_all() создаёт только отсутствующие таблицы, поэтому новую
    колонку submissions.answer приходится добавлять отдельно.
    """
    inspector = inspect(db.engine)
    if "submissions" not in inspector.get_table_names():
        return

    columns = {column["name"] for column in inspector.get_columns("submissions")}
    if "answer" in columns:
        return

    with db.engine.begin() as connection:
        connection.execute(
            text("ALTER TABLE submissions ADD COLUMN answer TEXT NOT NULL DEFAULT ''")
        )


def create_app(config_class=Config) -> Flask:
    app = Flask(__name__, instance_relative_config=True)
    app.config.from_object(config_class)
    validate_security_config(app.config)
    app.json.ensure_ascii = False

    os.makedirs(app.instance_path, exist_ok=True)

    db.init_app(app)
    jwt.init_app(app)
    cors.init_app(
        app,
        resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
        supports_credentials=True,
    )
    sock.init_app(app)

    register_jwt_callbacks(jwt)
    register_error_handlers(app)
    register_cli(app)
    register_terminal_routes(sock)

    app.register_blueprint(api_bp, url_prefix="/api")
    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(scenarios_bp, url_prefix="/api")
    app.register_blueprint(sandbox_bp, url_prefix="/api")
    app.register_blueprint(profile_bp, url_prefix="/api")
    app.register_blueprint(admin_bp, url_prefix="/api/admin")

    # Для MVP схема создаётся автоматически. На следующем этапе — Alembic.
    if app.config.get("AUTO_CREATE_DB"):
        with app.app_context():
            db.create_all()
            _sync_schema()

    start_janitor(app)
    start_collector(app)

    return app
