from app.extensions import db
from app.models import SandboxSession, User


def test_admin_endpoints_forbidden_for_students(client, registered):
    assert client.get("/api/admin/stats").status_code == 403


def test_admin_requires_authentication(client):
    assert client.get("/api/admin/stats").status_code == 401


def test_admin_stats(admin_client, registered):
    response = admin_client.get("/api/admin/stats")

    assert response.status_code == 200
    stats = response.get_json()["stats"]
    assert stats["users"]["total"] >= 2
    assert stats["users"]["admins"] >= 1
    assert stats["scenarios"]["total"] >= 4
    assert stats["sandboxes"]["idle_timeout_seconds"] > 0
    assert "recent_submissions" in stats


def test_admin_lists_and_updates_users(admin_client, registered):
    response = admin_client.get("/api/admin/users")

    assert response.status_code == 200
    users = response.get_json()["users"]
    student = next(user for user in users if user["email"] == "student@example.com")
    assert student["role"] == "student"
    assert "is_active" in student

    promoted = admin_client.patch(
        f"/api/admin/users/{student['id']}",
        json={"role": "admin"},
    )
    assert promoted.status_code == 200
    assert promoted.get_json()["user"]["role"] == "admin"

    disabled = admin_client.patch(
        f"/api/admin/users/{student['id']}",
        json={"is_active": False},
    )
    assert disabled.status_code == 200
    assert disabled.get_json()["user"]["is_active"] is False


def test_admin_cannot_demote_self(admin_client):
    response = admin_client.get("/api/admin/users")
    admin = next(
        user for user in response.get_json()["users"] if user["email"] == "admin@example.com"
    )

    demote = admin_client.patch(
        f"/api/admin/users/{admin['id']}",
        json={"role": "student"},
    )

    assert demote.status_code == 400
    assert demote.get_json()["code"] == "self_protection"


def test_admin_user_validation(admin_client, registered):
    response = admin_client.get("/api/admin/users")
    student = next(
        user for user in response.get_json()["users"] if user["email"] == "student@example.com"
    )

    invalid = admin_client.patch(
        f"/api/admin/users/{student['id']}",
        json={"role": "superuser", "is_active": "yes"},
    )

    assert invalid.status_code == 422
    fields = invalid.get_json()["fields"]
    assert "role" in fields
    assert "is_active" in fields


def test_admin_scenario_crud(admin_client):
    payload = {
        "slug": "dns-basics",
        "title": "Основы DNS",
        "summary": "Разберитесь, как устроены DNS-запросы.",
        "description": "Инструкция сценария.",
        "category": "Сеть",
        "difficulty": "Начальный",
        "estimated_minutes": 12,
        "points": 110,
        "target_host": "target",
        "check_script": "/opt/securelab/checks/port_scan.sh",
        "order_index": 9,
    }

    created = admin_client.post("/api/admin/scenarios", json=payload)
    assert created.status_code == 201
    scenario = created.get_json()["scenario"]
    assert scenario["slug"] == "dns-basics"
    assert scenario["is_active"] is True

    duplicate = admin_client.post("/api/admin/scenarios", json=payload)
    assert duplicate.status_code == 422
    assert "slug" in duplicate.get_json()["fields"]

    updated = admin_client.patch(
        f"/api/admin/scenarios/{scenario['id']}",
        json={"title": "DNS для начинающих", "is_active": False},
    )
    assert updated.status_code == 200
    assert updated.get_json()["scenario"]["title"] == "DNS для начинающих"
    assert updated.get_json()["scenario"]["is_active"] is False

    listed = admin_client.get("/api/admin/scenarios")
    assert any(item["id"] == scenario["id"] for item in listed.get_json()["scenarios"])

    deleted = admin_client.delete(f"/api/admin/scenarios/{scenario['id']}")
    assert deleted.status_code == 204

    missing = admin_client.patch(
        f"/api/admin/scenarios/{scenario['id']}",
        json={"title": "Нет"},
    )
    assert missing.status_code == 404


def test_admin_scenario_validation(admin_client):
    response = admin_client.post(
        "/api/admin/scenarios",
        json={"slug": "Bad Slug!", "title": "", "summary": "", "description": ""},
    )

    assert response.status_code == 422
    fields = response.get_json()["fields"]
    assert "slug" in fields
    assert "title" in fields
    assert "summary" in fields
    assert "description" in fields


def test_admin_lists_sessions_and_containers(admin_client, registered, app, monkeypatch):
    with app.app_context():
        student = User.query.filter_by(email="student@example.com").one()
        student_id = student.id
        if db.session.get(SandboxSession, student_id) is None:
            db.session.add(
                SandboxSession(
                    user_id=student_id,
                    sandbox_name=f"securelab-sandbox-{student_id}",
                )
            )
            db.session.commit()

    import app.api.admin as admin_api

    monkeypatch.setattr(
        admin_api.sandbox_service,
        "list_sandbox_containers",
        lambda: [
            {
                "user_id": student_id,
                "container_id": "abc123",
                "name": f"securelab-sandbox-{student_id}",
                "status": "running",
                "started_at": "2026-01-01T00:00:00Z",
            }
        ],
    )

    response = admin_client.get("/api/admin/sandboxes")

    assert response.status_code == 200
    sandboxes = response.get_json()["sandboxes"]
    row = next(item for item in sandboxes if item["user_id"] == student_id)
    assert row["status"] == "running"
    assert row["container"]["container_id"] == "abc123"
    assert row["session"]["is_active"] is True


def test_admin_can_stop_sandbox(admin_client, registered, app, monkeypatch):
    import app.api.admin as admin_api

    with app.app_context():
        student = User.query.filter_by(email="student@example.com").one()
        student_id = student.id
        db.session.add(
            SandboxSession(
                user_id=student_id,
                sandbox_name=f"securelab-sandbox-{student_id}",
            )
        )
        db.session.commit()

    calls = []
    monkeypatch.setattr(
        admin_api.sandbox_service,
        "cleanup_user",
        lambda user_id: calls.append(user_id),
    )

    response = admin_client.post(f"/api/admin/sandboxes/{student_id}/stop")

    assert response.status_code == 204
    assert calls == [student_id]

    with app.app_context():
        session = db.session.get(SandboxSession, student_id)
        assert session.stopped_at is not None


def test_admin_stop_sandbox_busy_returns_409(admin_client, registered, app, monkeypatch):
    import app.api.admin as admin_api
    from app.services.sandbox import SandboxBusy

    with app.app_context():
        student_id = User.query.filter_by(email="student@example.com").one().id

    def raise_busy(_user_id):
        raise SandboxBusy("Песочница уже запускается или останавливается.")

    monkeypatch.setattr(admin_api.sandbox_service, "cleanup_user", raise_busy)

    response = admin_client.post(f"/api/admin/sandboxes/{student_id}/stop")

    assert response.status_code == 409
    assert response.get_json()["code"] == "sandbox_busy"


def test_admin_cleanup_can_force(admin_client, monkeypatch):
    import app.api.admin as admin_api

    captured = {}

    def fake_cleanup(*, force=False):
        captured["force"] = force
        return {"checked": 2, "cleaned": [1, 2]}

    monkeypatch.setattr(admin_api.janitor, "cleanup_idle_sandboxes", fake_cleanup)

    response = admin_client.post(
        "/api/admin/sandboxes/cleanup",
        json={"force": True},
    )

    assert response.status_code == 200
    assert response.get_json()["cleaned"] == [1, 2]
    assert captured["force"] is True
