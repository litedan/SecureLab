from datetime import timedelta

import pytest

from app import create_app
from app.config import Config
from app.extensions import db
from app.models import User
from app.seed import seed_scenarios


@pytest.fixture()
def app(tmp_path):
    class TestConfig(Config):
        TESTING = True
        AUTO_CREATE_DB = False
        SQLALCHEMY_DATABASE_URI = f"sqlite:///{tmp_path / 'test.db'}"
        SQLALCHEMY_ENGINE_OPTIONS = {}
        JWT_SECRET_KEY = "test-jwt-secret-key-at-least-32-bytes-long"
        JWT_ACCESS_TOKEN_EXPIRES = timedelta(minutes=15)
        CORS_ORIGINS = ["http://localhost"]

    application = create_app(TestConfig)

    with application.app_context():
        db.create_all()
        seed_scenarios()

    yield application

    with application.app_context():
        db.session.remove()
        db.drop_all()


@pytest.fixture()
def client(app):
    return app.test_client()


@pytest.fixture()
def student_payload():
    return {
        "email": "student@example.com",
        "password": "Passw0rd!",
        "full_name": "Иван Студентов",
    }


@pytest.fixture()
def registered(client, student_payload):
    response = client.post("/api/auth/register", json=student_payload)
    assert response.status_code == 201
    return response.get_json()


@pytest.fixture()
def admin_client(app):
    with app.app_context():
        admin = User.query.filter_by(email="admin@example.com").first()
        if admin is None:
            admin = User(
                email="admin@example.com",
                full_name="Администратор Тестов",
                role="admin",
            )
            admin.set_password("Admin12345")
            db.session.add(admin)
            db.session.commit()

    client = app.test_client()
    response = client.post(
        "/api/auth/login",
        json={"email": "admin@example.com", "password": "Admin12345"},
    )
    assert response.status_code == 200
    return client
