from pathlib import Path
from types import SimpleNamespace

import pytest

from app.services import sandbox as sandbox_service
from app.services.locks import LockBusy, user_lock

ROOT = Path(__file__).resolve().parents[2]


class FakeContainer:
    def __init__(self, name: str, status: str = "running"):
        self.id = f"{name}-id"
        self.name = name
        self.status = status
        self.attrs = {
            "State": {
                "Status": status,
                "StartedAt": "2026-01-01T00:00:00Z",
            }
        }
        self.labels = {}
        self.exec_calls = []

    def reload(self):
        return None

    def remove(self, **kwargs):
        return None

    def exec_run(self, **kwargs):
        self.exec_calls.append(kwargs)
        return SimpleNamespace(exit_code=0, output=b"ok")


class FakeNetwork:
    def __init__(self, name: str):
        self.name = name
        self.id = name

    def remove(self):
        return None


class FakeImages:
    def __init__(self):
        self.seen = []

    def get(self, image: str):
        self.seen.append(image)
        return object()


class FakeContainers:
    def __init__(self):
        self.runs = []
        self.sandbox = FakeContainer("securelab-sandbox-1")
        self.target = FakeContainer("securelab-target-1")

    def run(self, **kwargs):
        self.runs.append(kwargs)
        if kwargs["labels"].get(sandbox_service.ROLE_LABEL) == "sandbox":
            return self.sandbox
        return self.target

    def list(self, all=False, filters=None):
        labels = (filters or {}).get("label", [])
        if "securelab.role=sandbox" in labels:
            return [self.sandbox] if self.sandbox.status == "running" else []
        return []


class FakeNetworks:
    def __init__(self):
        self.created = []

    def create(self, **kwargs):
        network = FakeNetwork(kwargs["name"])
        self.created.append(kwargs)
        return network

    def list(self, filters=None):
        return []


class FakeApi:
    def create_networking_config(self, value):
        return value

    def create_endpoint_config(self, **kwargs):
        return kwargs

    def exec_resize(self, *args, **kwargs):
        return None


class FakeClient:
    def __init__(self):
        self.images = FakeImages()
        self.containers = FakeContainers()
        self.networks = FakeNetworks()
        self.api = FakeApi()


def test_start_sandbox_keeps_isolation_and_uses_separate_images(app, monkeypatch):
    fake = FakeClient()
    monkeypatch.setattr(sandbox_service, "get_client", lambda: fake)

    with app.app_context():
        app.config["SANDBOX_IMAGE"] = "sandbox:test"
        app.config["TARGET_IMAGE"] = "target:test"
        status = sandbox_service.start_sandbox(7)

    assert status["status"] == "running"
    assert set(fake.images.seen) == {"sandbox:test", "target:test"}

    target_run, sandbox_run = fake.containers.runs
    assert target_run["image"] == "target:test"
    assert sandbox_run["image"] == "sandbox:test"

    assert fake.networks.created[0]["internal"] is True
    for run in (target_run, sandbox_run):
        assert run["cap_drop"] == ["ALL"]
        assert run["security_opt"] == ["no-new-privileges:true"]
        assert run["read_only"] is True
        assert run["pids_limit"]
        assert run["mem_limit"]

    assert "mode=0755" in sandbox_run["tmpfs"]["/home/student"]


def test_run_check_executes_script_as_root(app, monkeypatch):
    fake = FakeClient()
    monkeypatch.setattr(sandbox_service, "get_client", lambda: fake)

    with app.app_context():
        passed, output = sandbox_service.run_check(1, "/opt/securelab/checks/port_scan.sh")

    assert passed is True
    assert output == "ok"
    call = fake.containers.sandbox.exec_calls[0]
    assert call["user"] == "root"
    assert call["cmd"] == ["/bin/bash", "/opt/securelab/checks/port_scan.sh"]


def test_read_answer_reads_student_file(app, monkeypatch):
    fake = FakeClient()
    monkeypatch.setattr(sandbox_service, "get_client", lambda: fake)

    with app.app_context():
        answer = sandbox_service.read_answer(1, "/opt/securelab/checks/port_scan.sh")

    assert answer == "ok"
    call = fake.containers.sandbox.exec_calls[0]
    assert call["user"] == "root"
    assert call["cmd"] == ["cat", "/home/student/answer.txt"]


def test_sandbox_image_contains_no_answers_and_target_is_separate():
    dockerfile = (ROOT / "sandbox" / "Dockerfile").read_text(encoding="utf-8")
    target_dockerfile = (ROOT / "sandbox" / "Dockerfile.target").read_text(encoding="utf-8")

    assert "COPY target.py" not in dockerfile
    assert "chmod 700 /opt/securelab/checks" in dockerfile
    assert "COPY target.py" in target_dockerfile
    assert "COPY checks" not in target_dockerfile


def test_user_lock_blocks_concurrent_operation_for_same_user(app):
    with app.app_context():
        with user_lock(42):
            with pytest.raises(LockBusy):
                with user_lock(42):
                    pass
            with user_lock(43):
                pass


def test_cleanup_user_reports_busy_when_locked(app, monkeypatch):
    def fail_get_client():
        raise AssertionError("Docker не должен вызываться при занятой блокировке")

    monkeypatch.setattr(sandbox_service, "get_client", fail_get_client)

    with app.app_context():
        with user_lock(42):
            with pytest.raises(sandbox_service.SandboxBusy):
                sandbox_service.cleanup_user(42)
