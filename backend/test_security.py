
import importlib.util
import sqlite3

import pytest
from fastapi.testclient import TestClient

import backend.main as api
import backend.init_db as database


TEST_TOKEN = "test-security-token"
ALLOWED_ORIGIN = "https://edumath.example.com"


@pytest.fixture
def protected_api(tmp_path, monkeypatch):
    db_path = tmp_path / "security.sqlite3"

    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("API_WRITE_TOKEN", TEST_TOKEN)
    monkeypatch.setenv("CORS_ORIGINS", ALLOWED_ORIGIN)
    monkeypatch.setenv("DB_PATH", str(db_path))

    monkeypatch.setattr(database, "DB_PATH", db_path)
    database.init_db()

    spec = importlib.util.spec_from_file_location(
        "security_api", api.__file__
    )

    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    return module


@pytest.fixture
def client(protected_api):
    with TestClient(protected_api.app) as test_client:
        yield test_client


@pytest.fixture
def interaction(protected_api):
    with sqlite3.connect(protected_api.DB_PATH) as conn:
        course_id = conn.execute(
            "SELECT course_id FROM courses "
            "WHERE course_id > 0 LIMIT 1"
        ).fetchone()[0]

    return {
        "user_id": 99999,
        "course_id": course_id,
        "weight": 1.0
    }


# Проверяем доступность каталога без токена
def test_public_courses(client):
    response = client.get("/courses")

    assert response.status_code == 200
    assert len(response.json()) > 0


# Проверяем запрет записи без токена
def test_write_without_token(client, interaction, protected_api):
    response = client.post(
        "/interactions",
        json=interaction
    )

    assert response.status_code == 403

    with sqlite3.connect(protected_api.DB_PATH) as conn:
        count = conn.execute(
            "SELECT COUNT(*) FROM interactions WHERE user_id = ?",
            (interaction["user_id"],)
        ).fetchone()[0]

    assert count == 0


# Проверяем запрет записи с неправильным токеном
def test_write_invalid_token(client, interaction):
    response = client.post(
        "/interactions",
        json=interaction,
        headers={
            "X-Edumath-Write-Token": "wrong-token"
        }
    )

    assert response.status_code == 403


# Проверяем запись с правильным токеном
def test_write_valid_token(client, interaction, protected_api):
    response = client.post(
        "/interactions",
        json=interaction,
        headers={
            "X-Edumath-Write-Token": TEST_TOKEN
        }
    )

    assert response.status_code == 200
    assert response.json()["status"] == "saved"

    with sqlite3.connect(protected_api.DB_PATH) as conn:
        row = conn.execute(
            "SELECT weight FROM interactions "
            "WHERE user_id = ? AND course_id = ?",
            (
                interaction["user_id"],
                interaction["course_id"]
            )
        ).fetchone()

    assert row == (1.0,)


# Проверяем запрет записи без настроенного серверного токена
def test_missing_server_token(
    client, interaction, protected_api, monkeypatch
):
    monkeypatch.setattr(
        protected_api, "API_WRITE_TOKEN", ""
    )

    response = client.post(
        "/interactions",
        json=interaction,
        headers={
            "X-Edumath-Write-Token": TEST_TOKEN
        }
    )

    assert response.status_code == 403


# Проверяем разрешённый адрес Frontend
def test_allowed_cors(client):
    response = client.options(
        "/interactions",
        headers={
            "Origin": ALLOWED_ORIGIN,
            "Access-Control-Request-Method": "POST"
        }
    )

    assert response.status_code == 200
    assert response.headers.get(
        "access-control-allow-origin"
    ) == ALLOWED_ORIGIN


# Проверяем посторонний адрес
def test_denied_cors(client):
    response = client.options(
        "/interactions",
        headers={
            "Origin": "https://unknown.example.com",
            "Access-Control-Request-Method": "POST"
        }
    )

    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers
