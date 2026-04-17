import json
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app

WORKSPACE_DIR = Path("workspace")


@pytest.fixture(autouse=True)
def clean_workspace():
    if WORKSPACE_DIR.exists():
        shutil.rmtree(WORKSPACE_DIR)
    yield
    if WORKSPACE_DIR.exists():
        shutil.rmtree(WORKSPACE_DIR)


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def _create_handler_manually(name: str, body: str, route_key: str):
    handlers_dir = WORKSPACE_DIR / "handlers"
    handlers_dir.mkdir(parents=True, exist_ok=True)
    (handlers_dir / f"{name}.py").write_text(body)

    routes_file = WORKSPACE_DIR / "routes.json"
    routes = json.loads(routes_file.read_text()) if routes_file.exists() else {}
    routes[route_key] = {"module": f"handlers.{name}", "function": "handle"}
    routes_file.write_text(json.dumps(routes, indent=2) + "\n")


class TestRuntimeAPI:
    def test_dispatch_handler(self, client):
        _create_handler_manually(
            "hello",
            'def handle(request: dict) -> dict:\n    return {"msg": "hi"}\n',
            "GET /hello",
        )
        resp = client.get("/api/hello")
        assert resp.status_code == 200
        assert resp.json() == {"msg": "hi"}

    def test_dispatch_with_query_params(self, client):
        _create_handler_manually(
            "greet",
            (
                "def handle(request: dict) -> dict:\n"
                '    name = request["query_params"].get("name", "World")\n'
                '    return {"msg": f"Hello, {name}"}\n'
            ),
            "GET /greet",
        )
        resp = client.get("/api/greet?name=Alice")
        assert resp.status_code == 200
        assert resp.json() == {"msg": "Hello, Alice"}

    def test_404_for_unknown_route(self, client):
        resp = client.get("/api/nonexistent")
        assert resp.status_code == 404


class TestAdminAPI:
    def test_list_routes_empty(self, client):
        resp = client.get("/admin/routes")
        assert resp.status_code == 200
        assert resp.json() == {}

    def test_list_routes_with_handler(self, client):
        _create_handler_manually(
            "hello",
            'def handle(request: dict) -> dict:\n    return {"msg": "hi"}\n',
            "GET /hello",
        )
        resp = client.get("/admin/routes")
        assert resp.status_code == 200
        assert "GET /hello" in resp.json()

    def test_history(self, client):
        resp = client.get("/admin/history")
        assert resp.status_code == 200
        assert "history" in resp.json()
