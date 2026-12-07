from flask import Blueprint, jsonify
from sqlalchemy import text

from ..extensions import db

api_bp = Blueprint("api", __name__)


@api_bp.get("/health")
def health():
    """Проверка живости API и доступности базы данных."""
    try:
        db.session.execute(text("SELECT 1"))
        database = "ok"
    except Exception:  # pragma: no cover - зависит от инфраструктуры
        db.session.rollback()
        database = "unavailable"

    status = "ok" if database == "ok" else "degraded"
    payload = {"status": status, "service": "securelab-api", "database": database}
    return jsonify(payload), 200 if status == "ok" else 503
