from pathlib import Path

import app.api.scenarios as scenarios_api
from app.extensions import db
from app.models import Scenario, Submission
from app.services.sandbox import SandboxNotRunning


def test_list_scenarios(client, registered):
    response = client.get("/api/scenarios")

    assert response.status_code == 200
    scenarios = response.get_json()["scenarios"]
    slugs = {item["slug"] for item in scenarios}
    assert "port-scan" in slugs
    assert "basic-firewall" in slugs
    assert {
        "sqli-login",
        "command-injection",
        "web-bruteforce",
        "idor-access",
        "cookie-tampering",
    } <= slugs
    assert len(scenarios) == 10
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
    assert scripts["sqli-login"].endswith("sqli_login.sh")
    assert scripts["command-injection"].endswith("command_injection.sh")
    assert scripts["web-bruteforce"].endswith("web_bruteforce.sh")
    assert scripts["idor-access"].endswith("idor_access.sh")
    assert scripts["cookie-tampering"].endswith("cookie_tampering.sh")


def test_red_team_scenario_detail(client, registered):
    response = client.get("/api/scenarios/sqli-login")

    assert response.status_code == 200
    body = response.get_json()["scenario"]
    assert body["title"] == "SQL-инъекция: обход входа"
    assert body["category"] == "Сетевые атаки"
    assert body["target_host"] == "target"
    assert "```sh" in body["description"]
    assert body["submissions"] == []


def test_seed_is_idempotent(app):
    from app.seed import seed_scenarios

    with app.app_context():
        seed_scenarios()
        seed_scenarios()

        assert Scenario.query.count() == 10


def test_red_team_checks_match_target():
    repo_root = Path(__file__).resolve().parents[2]
    target_source = (repo_root / "sandbox" / "target.py").read_text(encoding="utf-8")
    expected = {
        "sqli_login.sh": "SL{sqli_login_7b21}",
        "command_injection.sh": "SL{command_injection_4d0c}",
        "web_bruteforce.sh": "student2026",
        "idor_access.sh": "SL{idor_access_2f9a}",
        "cookie_tampering.sh": "SL{cookie_tampering_8c3e}",
    }

    for script, value in expected.items():
        script_source = (repo_root / "sandbox" / "checks" / script).read_text(encoding="utf-8")
        assert value in script_source
        assert value in target_source

    wordlist = (
        (repo_root / "sandbox" / "wordlists" / "passwords.txt")
        .read_text(encoding="utf-8")
        .splitlines()
    )
    assert "student2026" in wordlist
    assert wordlist[0] != "student2026"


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
