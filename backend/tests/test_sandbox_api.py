import app.api.sandbox as sandbox_api
from app.services.sandbox import SandboxNotRunning, SandboxUnavailable


def test_sandbox_status_unavailable(client, registered, monkeypatch):
    monkeypatch.setattr(
        sandbox_api.sandbox_service,
        "get_status",
        lambda user_id: {"status": "unavailable", "message": "Docker недоступен"},
    )

    response = client.get("/api/sandbox")

    assert response.status_code == 200
    assert response.get_json()["sandbox"]["status"] == "unavailable"


def test_start_sandbox(client, registered, monkeypatch):
    monkeypatch.setattr(
        sandbox_api.sandbox_service,
        "start_sandbox",
        lambda user_id: {"status": "running", "target_host": "target"},
    )

    response = client.post("/api/sandbox/start")

    assert response.status_code == 201
    body = response.get_json()["sandbox"]
    assert body["status"] == "running"
    assert body["target_host"] == "target"


def test_start_sandbox_unavailable(client, registered, monkeypatch):
    def raise_unavailable(_user_id):
        raise SandboxUnavailable("Образ песочницы не найден.")

    monkeypatch.setattr(sandbox_api.sandbox_service, "start_sandbox", raise_unavailable)

    response = client.post("/api/sandbox/start")

    assert response.status_code == 503
    body = response.get_json()
    assert body["code"] == "sandbox_unavailable"
    assert "Образ" in body["message"]


def test_stop_sandbox(client, registered, monkeypatch):
    calls = []
    monkeypatch.setattr(
        sandbox_api.sandbox_service,
        "stop_sandbox",
        lambda user_id: calls.append(user_id),
    )

    response = client.post("/api/sandbox/stop")

    assert response.status_code == 204
    assert calls


def test_terminal_token(client, registered, monkeypatch, app):
    monkeypatch.setattr(
        sandbox_api.sandbox_service,
        "get_running_container",
        lambda user_id: object(),
    )

    response = client.post("/api/sandbox/terminal-token")

    assert response.status_code == 200
    body = response.get_json()
    assert body["expires_in"] == 60
    assert "token" not in body

    set_cookie = response.headers.get("Set-Cookie", "")
    assert "securelab_terminal=" in set_cookie
    assert "HttpOnly" in set_cookie
    assert "Path=/ws/terminal" in set_cookie

    cookie = client.get_cookie("securelab_terminal", path="/ws/terminal")
    assert cookie is not None

    from flask_jwt_extended import decode_token

    with app.app_context():
        payload = decode_token(cookie.value)
        assert payload["scope"] == "terminal"
        assert payload["type"] == "access"

    # Терминальный тикет нельзя использовать на обычных API-эндпоинтах.
    api_response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {cookie.value}"},
    )
    assert api_response.status_code == 401
    assert api_response.get_json()["code"] == "token_scope_invalid"


def test_start_sandbox_busy_returns_409(client, registered, monkeypatch):
    from app.services.sandbox import SandboxBusy

    def raise_busy(_user_id):
        raise SandboxBusy("Песочница уже запускается или останавливается.")

    monkeypatch.setattr(sandbox_api.sandbox_service, "start_sandbox", raise_busy)

    response = client.post("/api/sandbox/start")

    assert response.status_code == 409
    assert response.get_json()["code"] == "sandbox_busy"


def test_stop_sandbox_busy_returns_409(client, registered, monkeypatch):
    from app.services.sandbox import SandboxBusy

    def raise_busy(_user_id):
        raise SandboxBusy("Песочница уже запускается или останавливается.")

    monkeypatch.setattr(sandbox_api.sandbox_service, "stop_sandbox", raise_busy)

    response = client.post("/api/sandbox/stop")

    assert response.status_code == 409
    assert response.get_json()["code"] == "sandbox_busy"


def test_terminal_token_requires_running_sandbox(client, registered, monkeypatch):
    def raise_not_running(_user_id):
        raise SandboxNotRunning("Песочница не запущена.")

    monkeypatch.setattr(
        sandbox_api.sandbox_service,
        "get_running_container",
        raise_not_running,
    )

    response = client.post("/api/sandbox/terminal-token")

    assert response.status_code == 409
    assert response.get_json()["code"] == "sandbox_not_running"


def test_sandbox_requires_auth(client):
    response = client.get("/api/sandbox")

    assert response.status_code == 401
