from io import BytesIO

from app.extensions import db
from app.models import Scenario, Submission


def test_profile_requires_auth(client):
    assert client.get("/api/profile").status_code == 401


def test_profile_for_new_student(client, registered):
    response = client.get("/api/profile")

    assert response.status_code == 200
    body = response.get_json()
    assert body["user"]["email"] == "student@example.com"
    assert body["stats"]["total_scenarios"] >= 4
    assert body["stats"]["solved_scenarios"] == 0
    assert body["stats"]["total_attempts"] == 0
    assert body["stats"]["points"] == 0
    assert body["stats"]["max_points"] > 0
    assert body["sandbox"]["status"] in {"stopped", "running", "unavailable"}
    assert body["recent_submissions"] == []


def test_profile_aggregates_attempts(client, registered, app):
    user_id = registered["user"]["id"]

    with app.app_context():
        scenario = Scenario.query.filter_by(slug="port-scan").one()
        other = Scenario.query.filter_by(slug="hidden-path").one()
        db.session.add_all(
            [
                Submission(
                    user_id=user_id,
                    scenario_id=scenario.id,
                    passed=False,
                    score=0,
                    output="FAIL",
                ),
                Submission(
                    user_id=user_id,
                    scenario_id=scenario.id,
                    passed=True,
                    score=scenario.points,
                    output="SUCCESS",
                ),
                Submission(
                    user_id=user_id,
                    scenario_id=other.id,
                    passed=True,
                    score=other.points,
                    output="SUCCESS",
                ),
            ]
        )
        db.session.commit()
        expected_points = scenario.points + other.points

    response = client.get("/api/profile")
    body = response.get_json()

    assert response.status_code == 200
    assert body["stats"]["solved_scenarios"] == 2
    assert body["stats"]["total_attempts"] == 3
    assert body["stats"]["passed_attempts"] == 2
    assert body["stats"]["points"] == expected_points
    assert len(body["recent_submissions"]) == 3
    assert body["recent_submissions"][0]["passed"] is True


def test_update_profile_name(client, registered):
    response = client.patch("/api/profile", json={"full_name": "  Новое Имя  "})

    assert response.status_code == 200
    body = response.get_json()
    assert body["user"]["full_name"] == "Новое Имя"
    assert client.get("/api/profile").get_json()["user"]["full_name"] == "Новое Имя"


def test_update_profile_name_too_long(client, registered):
    response = client.patch("/api/profile", json={"full_name": "x" * 121})

    assert response.status_code == 422
    assert "full_name" in response.get_json()["fields"]


def test_change_password(client, registered):
    response = client.post(
        "/api/profile/password",
        json={"current_password": "Passw0rd!", "new_password": "NewPassw0rd"},
    )

    assert response.status_code == 200

    client.post("/api/auth/logout")
    login = client.post(
        "/api/auth/login",
        json={"email": "student@example.com", "password": "NewPassw0rd"},
    )
    assert login.status_code == 200


def test_change_password_rejects_wrong_current(client, registered):
    response = client.post(
        "/api/profile/password",
        json={"current_password": "wrong", "new_password": "NewPassw0rd"},
    )

    assert response.status_code == 422
    assert "current_password" in response.get_json()["fields"]


def test_change_password_rejects_weak_password(client, registered):
    response = client.post(
        "/api/profile/password",
        json={"current_password": "Passw0rd!", "new_password": "short"},
    )

    assert response.status_code == 422
    assert "new_password" in response.get_json()["fields"]


def test_avatar_upload_and_delete(client, registered):
    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32

    response = client.post(
        "/api/profile/avatar",
        data={"avatar": (BytesIO(png), "avatar.png")},
        content_type="multipart/form-data",
    )

    assert response.status_code == 200
    user = response.get_json()["user"]
    assert user["avatar_version"] is not None

    avatar_response = client.get(f"/api/profile/avatar/{user['id']}")
    assert avatar_response.status_code == 200
    assert avatar_response.data == png
    assert avatar_response.headers["Cache-Control"] == "no-store"

    delete = client.delete("/api/profile/avatar")
    assert delete.status_code == 200
    assert delete.get_json()["user"]["avatar_version"] is None
    assert client.get(f"/api/profile/avatar/{user['id']}").status_code == 404


def test_avatar_rejects_non_image(client, registered):
    response = client.post(
        "/api/profile/avatar",
        data={"avatar": (BytesIO(b"hello"), "avatar.txt")},
        content_type="multipart/form-data",
    )

    assert response.status_code == 422
    assert response.get_json()["code"] == "avatar_type_invalid"
