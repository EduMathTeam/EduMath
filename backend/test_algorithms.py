
import sqlite3

import pytest
from fastapi.testclient import TestClient

import backend.main as api
import backend.init_db as database


@pytest.fixture
def client(tmp_path, monkeypatch):
    db_path = tmp_path / "test.sqlite3"

    monkeypatch.setattr(api, "DB_PATH", db_path)
    monkeypatch.setattr(database, "DB_PATH", db_path)

    database.init_db()

    with TestClient(api.app) as test_client:
        yield test_client


@pytest.fixture
def prepared_client(client):
    # Искусственные взаимодействия для тестирования
    interactions = [
        (1, 1, 1.0),
        (2, 1, 1.0),
        (3, 1, 0.8),
        (3, 2, 1.0),
        (3, 3, 0.8)
    ]

    for course_id in range(2, 13):
        interactions.append((2, course_id, 0.8))

    with sqlite3.connect(api.DB_PATH) as conn:
        conn.executemany("""
            INSERT INTO interactions (
                user_id, course_id, weight
            )
            VALUES (?, ?, ?)
        """, interactions)

    return client


def check_recommendations(data):
    assert len(data) == 10

    ids = [course["course_id"] for course in data]

    assert len(set(ids)) == 10
    assert 1 not in ids

    for course in data:
        assert "course_id" in course
        assert "title" in course
        assert "category" in course
        assert "score" in course
        assert 0 <= course["score"] <= 1


# Проверяем алгоритм по умолчанию
def test_default_algorithm(client):
    default = client.get(
        "/recommendations?user_id=1"
    )

    content = client.get(
        "/recommendations?user_id=1&algorithm=content"
    )

    assert default.status_code == 200
    assert content.status_code == 200
    assert default.json() == content.json()


# Проверяем контентный алгоритм
def test_content_algorithm(prepared_client):
    response = prepared_client.get(
        "/recommendations?user_id=1&algorithm=content"
    )

    assert response.status_code == 200
    check_recommendations(response.json())


# Проверяем SVD
def test_svd_algorithm(prepared_client):
    response = prepared_client.get(
        "/recommendations?user_id=1&algorithm=svd"
    )

    assert response.status_code == 200
    check_recommendations(response.json())


# Проверяем гибридный алгоритм
def test_hybrid_algorithm(prepared_client):
    response = prepared_client.get(
        "/recommendations?user_id=1&algorithm=hybrid"
    )

    assert response.status_code == 200
    check_recommendations(response.json())


# Проверяем несуществующий алгоритм
def test_invalid_algorithm(client):
    response = client.get(
        "/recommendations?user_id=1&algorithm=unknown"
    )

    assert response.status_code == 422


# Проверяем недостаток данных для SVD
def test_insufficient_svd_data(client):
    response = client.get(
        "/recommendations?user_id=1&algorithm=svd"
    )

    assert response.status_code == 409


# Проверяем недостаток данных для гибридной модели
def test_insufficient_hybrid_data(client):
    response = client.get(
        "/recommendations?user_id=1&algorithm=hybrid"
    )

    assert response.status_code == 409


# Проверяем пользователя без истории
def test_svd_cold_start(prepared_client):
    response = prepared_client.get(
        "/recommendations?user_id=999&algorithm=svd"
    )

    assert response.status_code == 409
