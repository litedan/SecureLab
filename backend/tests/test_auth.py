def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def cookie_value(client, name: str) -> str | None:
    # Refresh-cookie ограничена путём /api/auth, поэтому ищем её и там.
    for path in ("/", "/api/auth"):
        cookie = client.get_cookie(name, path=path)
        if cookie is not None:
            return cookie.value
    return None


def test_health(client):
    response = client.get("/api/health")

    assert response.status_code == 200
    body = response.get_json()
    assert body["status"] == "ok"
    assert body["database"] == "ok"


def test_register_sets_http_only_cookies(client, student_payload):
    response = client.post("/api/auth/register", json=student_payload)

    assert response.status_code == 201
    body = response.get_json()
    assert "access_token" not in body
    assert "refresh_token" not in body
    assert body["expires_in"] == 15 * 60
    assert body["user"]["email"] == "student@example.com"
    assert body["user"]["role"] == "student"
    assert "password" not in body["user"]
    assert "password_hash" not in body["user"]

    assert cookie_value(client, "securelab_access")
    assert cookie_value(client, "securelab_refresh")

    cookies = response.headers.getlist("Set-Cookie")
    access_cookie = next(item for item in cookies if item.startswith("securelab_access="))
    refresh_cookie = next(item for item in cookies if item.startswith("securelab_refresh="))
    assert "HttpOnly" in access_cookie
    assert "httponly" in access_cookie.lower()
    assert "samesite=lax" in access_cookie.lower()
    assert "path=/" in access_cookie.lower()
    assert "samesite=lax" in refresh_cookie.lower()
    assert "path=/api/auth" in refresh_cookie.lower()

    hint_cookie = next(item for item in cookies if item.startswith("securelab_session="))
    assert "HttpOnly" not in hint_cookie
    assert cookie_value(client, "securelab_session") == "1"


def test_register_normalizes_email(client):
    response = client.post(
        "/api/auth/register",
        json={"email": "  Student@Example.COM ", "password": "Passw0rd!"},
    )

    assert response.status_code == 201
    assert response.get_json()["user"]["email"] == "student@example.com"


def test_register_rejects_duplicate_email(client, registered, student_payload):
    response = client.post("/api/auth/register", json=student_payload)

    assert response.status_code == 409
    assert response.get_json()["code"] == "email_taken"


def test_register_validates_input(client):
    response = client.post(
        "/api/auth/register",
        json={"email": "not-an-email", "password": "short"},
    )

    assert response.status_code == 422
    body = response.get_json()
    assert body["code"] == "validation_error"
    assert "email" in body["fields"]
    assert "password" in body["fields"]


def test_register_handles_malformed_payload(client):
    list_response = client.post("/api/auth/register", json=["not", "an", "object"])
    assert list_response.status_code == 422

    number_response = client.post(
        "/api/auth/register",
        json={"email": 12345, "password": "Passw0rd!"},
    )
    assert number_response.status_code == 422
    assert "email" in number_response.get_json()["fields"]


def test_login_handles_malformed_payload(client):
    response = client.post("/api/auth/login", json="just a string")

    assert response.status_code == 422
    assert response.get_json()["code"] == "validation_error"


def test_login_and_me_use_cookies(client, registered, student_payload):
    response = client.post(
        "/api/auth/login",
        json={"email": student_payload["email"], "password": student_payload["password"]},
    )

    assert response.status_code == 200
    body = response.get_json()
    assert "access_token" not in body
    assert body["user"]["email"] == student_payload["email"]
    assert cookie_value(client, "securelab_access")

    # Отдельный клиент без cookie не авторизован.
    fresh_client = client.application.test_client()
    assert fresh_client.get("/api/auth/me").status_code == 401

    me_response = client.get("/api/auth/me")
    assert me_response.status_code == 200
    assert me_response.get_json()["user"]["email"] == student_payload["email"]


def test_header_auth_still_supported(client, registered):
    access = cookie_value(client, "securelab_access")

    response = client.get("/api/auth/me", headers=bearer(access))

    assert response.status_code == 200
    assert response.get_json()["user"]["email"] == "student@example.com"


def test_login_rejects_wrong_password(client, registered):
    response = client.post(
        "/api/auth/login",
        json={"email": "student@example.com", "password": "Wrong12345"},
    )

    assert response.status_code == 401
    assert response.get_json()["code"] == "invalid_credentials"


def test_me_requires_token(client):
    response = client.get("/api/auth/me")

    assert response.status_code == 401
    assert response.get_json()["code"] == "token_missing"


def test_refresh_rotates_cookies(client, registered):
    old_refresh = cookie_value(client, "securelab_refresh")

    response = client.post("/api/auth/refresh")

    assert response.status_code == 200
    new_refresh = cookie_value(client, "securelab_refresh")
    assert new_refresh
    assert new_refresh != old_refresh

    # Старый refresh-токен отозван после ротации.
    reused = client.post("/api/auth/refresh", headers=bearer(old_refresh))
    assert reused.status_code == 401
    assert reused.get_json()["code"] == "token_revoked"


def test_logout_revokes_access_and_refresh(client, registered):
    access = cookie_value(client, "securelab_access")
    refresh = cookie_value(client, "securelab_refresh")

    response = client.post("/api/auth/logout")
    assert response.status_code == 204

    # Cookie удалены из браузера.
    assert cookie_value(client, "securelab_access") in (None, "")
    assert cookie_value(client, "securelab_refresh") in (None, "")
    assert cookie_value(client, "securelab_session") in (None, "")

    me_response = client.get("/api/auth/me", headers=bearer(access))
    assert me_response.status_code == 401
    assert me_response.get_json()["code"] == "token_revoked"

    refresh_response = client.post("/api/auth/refresh", headers=bearer(refresh))
    assert refresh_response.status_code == 401
    assert refresh_response.get_json()["code"] == "token_revoked"


def test_logout_works_with_expired_access_token(client, registered, app):
    from datetime import timedelta

    from flask_jwt_extended import create_access_token

    from app.models import User

    refresh = cookie_value(client, "securelab_refresh")
    assert refresh
    client.delete_cookie("securelab_access", path="/")
    assert cookie_value(client, "securelab_access") is None

    with app.app_context():
        user = User.query.filter_by(email="student@example.com").one()
        expired_access = create_access_token(
            identity=str(user.id),
            expires_delta=timedelta(seconds=-1),
        )

    response = client.post("/api/auth/logout", headers=bearer(expired_access))
    assert response.status_code == 204
    assert cookie_value(client, "securelab_refresh") in (None, "")

    reuse = client.post("/api/auth/refresh", headers=bearer(refresh))
    assert reuse.status_code == 401
    assert reuse.get_json()["code"] == "token_revoked"


def test_logout_without_access_token_revokes_refresh_cookie(client, registered):
    refresh = cookie_value(client, "securelab_refresh")
    assert refresh
    client.delete_cookie("securelab_access", path="/")

    response = client.post("/api/auth/logout")

    assert response.status_code == 204
    assert cookie_value(client, "securelab_refresh") in (None, "")
    reuse = client.post("/api/auth/refresh", headers=bearer(refresh))
    assert reuse.status_code == 401
    assert reuse.get_json()["code"] == "token_revoked"
