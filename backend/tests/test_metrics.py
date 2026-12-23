from datetime import datetime, timedelta, timezone

import pytest

import app.api.sandbox as sandbox_api
import app.services.janitor as janitor
from app.extensions import db
from app.models import SandboxSession, Scenario, Submission, User
from app.services import metrics
from app.services.sandbox import SandboxUnavailable


@pytest.fixture(autouse=True)
def _reset_metrics():
    metrics.clear_all()
    yield
    metrics.clear_all()


class StatsContainer:
    def __init__(self, sequence, status: str = "running"):
        self.status = status
        self._sequence = list(sequence)
        self._last = self._sequence[-1] if self._sequence else _stats()

    def stats(self, stream=False):
        assert stream is False
        if self._sequence:
            self._last = self._sequence.pop(0)
        return self._last


def _stats(*, cpu_ns=0, mem_mb=32, rx=0, tx=0):
    return {
        "cpu_stats": {"cpu_usage": {"total_usage": cpu_ns}},
        "memory_stats": {"usage": mem_mb * 1024 * 1024, "limit": 256 * 1024 * 1024},
        "networks": {"eth0": {"rx_bytes": rx, "tx_bytes": tx}},
    }


def _fake_containers(monkeypatch, containers):
    calls = []

    def find_container(user_id, role):
        calls.append((user_id, role))
        value = containers
        if callable(value):
            value = value(user_id, role)
        if isinstance(value, dict):
            return value.get(role)
        return value

    monkeypatch.setattr(metrics.sandbox_service, "find_container", find_container)
    return calls


def _create_user_and_session(app, email: str, *, active: bool) -> int:
    now = datetime.now(timezone.utc)
    with app.app_context():
        user = User(email=email, full_name="Метрики", role="student")
        user.set_password("Passw0rd!")
        db.session.add(user)
        db.session.commit()
        session = SandboxSession(
            user_id=user.id,
            sandbox_name=f"securelab-sandbox-{user.id}",
            started_at=now,
            last_activity_at=now,
            stopped_at=None if active else now,
        )
        db.session.add(session)
        db.session.commit()
        return user.id


def test_sample_user_computes_deltas_and_keeps_ring_buffer(app, monkeypatch):
    sandbox = StatsContainer(
        [
            _stats(cpu_ns=0, mem_mb=40, rx=0, tx=0),
            _stats(cpu_ns=2_000_000_000, mem_mb=44, rx=1000, tx=200),
        ]
    )
    target = StatsContainer(
        [
            _stats(cpu_ns=0, mem_mb=30, rx=1000, tx=500),
            _stats(cpu_ns=3_000_000_000, mem_mb=31, rx=3400, tx=3800),
        ]
    )
    _fake_containers(monkeypatch, {"sandbox": sandbox, "target": target})

    t0 = datetime(2026, 12, 23, 12, 0, tzinfo=timezone.utc)
    first = metrics.sample_user(1, now_mono=100.0, now=t0)
    second = metrics.sample_user(1, now_mono=102.0, now=t0 + timedelta(seconds=2))

    assert first["sandbox"]["cpu"] == 0.0
    assert first["sandbox"]["rx_bps"] == 0.0
    assert first["sandbox"]["tx_bps"] == 0.0
    assert first["target"]["cpu"] == 0.0
    assert second["sandbox"] == {
        "cpu": 100.0,
        "mem_mb": 44.0,
        "rx_bps": 500.0,
        "tx_bps": 100.0,
    }
    assert second["target"] == {
        "cpu": 150.0,
        "mem_mb": 31.0,
        "rx_bps": 1200.0,
        "tx_bps": 1650.0,
    }
    assert second["ts"] == (t0 + timedelta(seconds=2)).isoformat()
    assert len(metrics.get_samples(1)) == 2

    for index in range(305):
        metrics.sample_user(
            1,
            now_mono=110.0 + index,
            now=t0 + timedelta(seconds=4 + index),
        )

    samples = metrics.get_samples(1)
    assert len(samples) == 300
    assert samples[-1]["ts"] == (t0 + timedelta(seconds=308)).isoformat()


def test_sample_user_clears_buffer_when_docker_unavailable_or_containers_missing(app, monkeypatch):
    containers = {
        "sandbox": StatsContainer([_stats()]),
        "target": StatsContainer([_stats()]),
    }
    _fake_containers(monkeypatch, containers)
    assert metrics.sample_user(1, now_mono=10.0) is not None
    assert len(metrics.get_samples(1)) == 1

    def raise_unavailable(_user_id, _role):
        raise SandboxUnavailable("Docker недоступен")

    monkeypatch.setattr(metrics.sandbox_service, "find_container", raise_unavailable)
    assert metrics.sample_user(1) is None
    assert metrics.get_samples(1) == []

    _fake_containers(monkeypatch, containers)
    assert metrics.sample_user(1, now_mono=20.0) is not None
    _fake_containers(monkeypatch, {"sandbox": None, "target": None})
    assert metrics.sample_user(1) is None
    assert metrics.get_samples(1) == []


def test_sample_active_sessions_skips_inactive_and_clears_stale(app, monkeypatch):
    active_id = _create_user_and_session(app, "active-metrics@example.com", active=True)
    stopped_id = _create_user_and_session(app, "stopped-metrics@example.com", active=False)

    containers = {
        "sandbox": StatsContainer([_stats()]),
        "target": StatsContainer([_stats()]),
    }
    calls = _fake_containers(monkeypatch, containers)

    metrics._add_sample(
        stopped_id,
        {"ts": "2026-12-23T12:00:00+00:00", "sandbox": {}, "target": {}},
    )

    with app.app_context():
        active_ids = metrics.sample_active_sessions()

    assert active_ids == [active_id]
    assert calls
    assert all(user_id == active_id for user_id, _role in calls)
    assert metrics.get_samples(stopped_id) == []
    assert len(metrics.get_samples(active_id)) == 1


def test_metrics_endpoint_returns_only_own_samples_and_safe_events(
    client, registered, app, monkeypatch
):
    user_id = registered["user"]["id"]
    containers = {
        "sandbox": StatsContainer([_stats(cpu_ns=0, mem_mb=40)]),
        "target": StatsContainer([_stats(cpu_ns=0, mem_mb=30)]),
    }
    _fake_containers(monkeypatch, containers)
    metrics.sample_user(user_id, now_mono=10.0)

    created_at = datetime(2026, 12, 23, 12, 30, tzinfo=timezone.utc)
    with app.app_context():
        scenario = Scenario.query.filter_by(slug="web-bruteforce").one()
        other = Scenario.query.filter_by(slug="port-scan").one()
        db.session.add(
            Submission(
                user_id=user_id,
                scenario_id=scenario.id,
                passed=False,
                score=0,
                output="секретный вывод проверки",
                answer="student2026",
                created_at=created_at,
            )
        )
        db.session.add(
            Submission(
                user_id=user_id,
                scenario_id=other.id,
                passed=True,
                score=100,
                output="другой сценарий",
                created_at=created_at + timedelta(seconds=5),
            )
        )
        db.session.commit()

    response = client.get("/api/sandbox/metrics?slug=web-bruteforce")

    assert response.status_code == 200
    body = response.get_json()
    assert len(body["samples"]) == 1
    assert set(body["samples"][0]) == {"ts", "sandbox", "target"}
    assert set(body["samples"][0]["sandbox"]) == {"cpu", "mem_mb", "rx_bps", "tx_bps"}
    assert set(body["samples"][0]["target"]) == {"cpu", "mem_mb", "rx_bps", "tx_bps"}
    assert body["events"] == [
        {
            "ts": created_at.isoformat(),
            "type": "check",
            "passed": False,
        }
    ]
    raw = response.get_data(as_text=True)
    assert "student2026" not in raw
    assert "секретный вывод" not in raw
    assert "check_script" not in raw

    anonymous = app.test_client()
    anonymous.post(
        "/api/auth/register",
        json={
            "email": "other-metrics@example.com",
            "password": "Passw0rd!",
            "full_name": "Другой Студент",
        },
    )
    other_body = anonymous.get("/api/sandbox/metrics?slug=web-bruteforce").get_json()
    assert other_body == {"samples": [], "events": []}


def test_metrics_endpoint_requires_auth(client):
    response = client.get("/api/sandbox/metrics")

    assert response.status_code == 401


def test_metrics_endpoint_survives_unavailable_docker(client, registered, monkeypatch):
    def raise_unavailable(_user_id, _role):
        raise SandboxUnavailable("Docker недоступен")

    monkeypatch.setattr(metrics.sandbox_service, "find_container", raise_unavailable)
    user_id = registered["user"]["id"]
    assert metrics.sample_user(user_id) is None

    response = client.get("/api/sandbox/metrics?slug=web-bruteforce")

    assert response.status_code == 200
    assert response.get_json()["samples"] == []


def test_stop_sandbox_clears_metrics(client, registered, monkeypatch):
    user_id = registered["user"]["id"]
    metrics._add_sample(
        user_id,
        {"ts": "2026-12-23T12:00:00+00:00", "sandbox": {}, "target": {}},
    )
    calls = []
    monkeypatch.setattr(
        sandbox_api.sandbox_service,
        "stop_sandbox",
        lambda uid: calls.append(uid),
    )

    response = client.post("/api/sandbox/stop")

    assert response.status_code == 204
    assert calls == [user_id]
    assert metrics.get_samples(user_id) == []


def test_janitor_clears_metrics_on_cleanup(app, monkeypatch):
    user_id = _create_user_and_session(app, "janitor-metrics@example.com", active=True)
    metrics._add_sample(
        user_id,
        {"ts": "2026-12-23T12:00:00+00:00", "sandbox": {}, "target": {}},
    )
    monkeypatch.setattr(janitor.sandbox_service, "cleanup_user", lambda uid: None)

    with app.app_context():
        result = janitor.cleanup_idle_sandboxes(force=True)

    assert result["cleaned"] == [user_id]
    assert metrics.get_samples(user_id) == []
