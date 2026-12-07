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
