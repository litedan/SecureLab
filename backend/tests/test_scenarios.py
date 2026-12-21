from pathlib import Path

import app.api.scenarios as scenarios_api
from app.extensions import db
from app.models import Scenario, Submission
from app.services import sandbox as sandbox_service
from app.services.sandbox import SandboxNotRunning

ROOT = Path(__file__).resolve().parents[2]


def test_list_scenarios(client, registered):
    response = client.get("/api/scenarios")

    assert response.status_code == 200
    scenarios = response.get_json()["scenarios"]
    slugs = {item["slug"] for item in scenarios}
    assert "port-scan" in slugs
    assert "basic-firewall" in slugs
    assert len(scenarios) == 5
    for scenario in scenarios:
        assert scenario["solved"] is False
        assert scenario["attempts"] == 0


def test_seed_refreshes_legacy_description(app):
    from app.seed import LEGACY_DESCRIPTIONS, PORT_SCAN_DESCRIPTION, seed_scenarios

    with app.app_context():
        scenario = Scenario.query.filter_by(slug="port-scan").one()
        scenario.description = LEGACY_DESCRIPTIONS["port-scan"]
        db.session.commit()

        seed_scenarios()

        refreshed = Scenario.query.filter_by(slug="port-scan").one()
        assert refreshed.description == PORT_SCAN_DESCRIPTION


def test_seed_keeps_custom_description(app):
    from app.seed import seed_scenarios

    with app.app_context():
        scenario = Scenario.query.filter_by(slug="port-scan").one()
        scenario.description = "Своё описание из админки"
        db.session.commit()

        seed_scenarios()

        refreshed = Scenario.query.filter_by(slug="port-scan").one()
        assert refreshed.description == "Своё описание из админки"


def test_scenario_detail(client, registered):
    response = client.get("/api/scenarios/port-scan")

    assert response.status_code == 200
    body = response.get_json()["scenario"]
    assert body["title"] == "Сканирование портов"
    assert body["target_host"] == "target"
    assert body["submissions"] == []


def test_new_scenarios_have_check_scripts(client, registered):
    response = client.get("/api/scenarios")

    scripts = {item["slug"]: item["check_script"] for item in response.get_json()["scenarios"]}
    assert scripts["port-scan"].endswith("port_scan.sh")
    assert scripts["http-headers"].endswith("http_headers.sh")
    assert scripts["hidden-path"].endswith("hidden_path.sh")
    assert scripts["service-banners"].endswith("service_banners.sh")
    assert scripts["basic-firewall"].endswith("firewall_rules.sh")


def test_unknown_scenario_returns_404(client, registered):
    response = client.get("/api/scenarios/unknown")

    assert response.status_code == 404
    assert response.get_json()["code"] == "scenario_not_found"


def test_check_saves_passed_submission(client, registered, monkeypatch, app):
    monkeypatch.setattr(
        scenarios_api.sandbox_service,
        "run_check",
        lambda user_id, script: (True, "SUCCESS: открытые TCP-порты найдены верно"),
    )

    response = client.post("/api/scenarios/port-scan/check")

    assert response.status_code == 200
    body = response.get_json()
    assert body["passed"] is True
    assert body["score"] == 100
    assert body["scenario"]["solved"] is True
    assert body["scenario"]["best_score"] == 100
    assert body["scenario"]["attempts"] == 1

    with app.app_context():
        submission = db.session.query(Submission).one()
        assert submission.passed is True
        assert submission.score == 100


def test_check_saves_student_answer(client, registered, monkeypatch, app):
    monkeypatch.setattr(
        scenarios_api.sandbox_service,
        "run_check",
        lambda user_id, script: (True, "SUCCESS: открытые TCP-порты найдены верно"),
    )
    monkeypatch.setattr(
        scenarios_api.sandbox_service,
        "read_answer",
        lambda user_id, script: "2222 8080 3306",
    )

    response = client.post("/api/scenarios/port-scan/check")

    assert response.status_code == 200
    body = response.get_json()
    assert body["submission"]["answer"] == "2222 8080 3306"
    assert body["scenario"]["submissions"][0]["answer"] == "2222 8080 3306"

    with app.app_context():
        submission = db.session.query(Submission).one()
        assert submission.answer == "2222 8080 3306"


def test_detail_keeps_solved_submission_in_history(client, registered, app):
    from datetime import datetime, timedelta, timezone

    user_id = registered["user"]["id"]
    with app.app_context():
        scenario = Scenario.query.filter_by(slug="port-scan").one()
        now = datetime.now(timezone.utc)
        db.session.add(
            Submission(
                user_id=user_id,
                scenario_id=scenario.id,
                passed=True,
                score=100,
                output="SUCCESS",
                answer="2222 8080 3306",
                created_at=now - timedelta(hours=2),
            )
        )
        for index in range(6):
            db.session.add(
                Submission(
                    user_id=user_id,
                    scenario_id=scenario.id,
                    passed=False,
                    score=0,
                    output="FAIL",
                    created_at=now - timedelta(minutes=index),
                )
            )
        db.session.commit()

    body = client.get("/api/scenarios/port-scan").get_json()["scenario"]

    assert body["solved"] is True
    assert body["last_submission"]["passed"] is False
    assert len(body["submissions"]) == 6
    assert any(
        item["passed"] and item["answer"] == "2222 8080 3306" for item in body["submissions"]
    )


def test_answer_files_match_check_scripts():
    checks_dir = ROOT / "sandbox" / "checks"
    scripts = {path.name for path in checks_dir.glob("*.sh")}

    assert scripts <= set(sandbox_service.ANSWER_FILES)

    for script_name, answer_file in sandbox_service.ANSWER_FILES.items():
        script_path = checks_dir / script_name
        if not script_path.exists():
            # Скрипты блока Red Team появляются в отдельной ветке.
            continue
        assert answer_file in script_path.read_text(encoding="utf-8")


def test_check_saves_failed_submission(client, registered, monkeypatch):
    monkeypatch.setattr(
        scenarios_api.sandbox_service,
        "run_check",
        lambda user_id, script: (False, "FAIL: неверный набор портов"),
    )

    response = client.post("/api/scenarios/port-scan/check")

    assert response.status_code == 200
    body = response.get_json()
    assert body["passed"] is False
    assert body["score"] == 0
    assert body["scenario"]["solved"] is False
    assert body["scenario"]["attempts"] == 1


def test_check_without_sandbox_returns_409(client, registered, monkeypatch):
    def raise_not_running(_user_id, _script):
        raise SandboxNotRunning("Песочница не запущена.")

    monkeypatch.setattr(scenarios_api.sandbox_service, "run_check", raise_not_running)

    response = client.post("/api/scenarios/port-scan/check")

    assert response.status_code == 409
    assert response.get_json()["code"] == "sandbox_not_running"


def test_scenarios_require_auth(client):
    response = client.get("/api/scenarios")

    assert response.status_code == 401
