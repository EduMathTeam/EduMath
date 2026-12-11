import os
import secrets
import sqlite3
import sys
from functools import lru_cache
from pathlib import Path
from typing import Literal

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field


PROJECT_ROOT = Path(__file__).resolve().parent.parent

DB_PATH = Path(os.getenv(
    "DB_PATH",
    str(Path(__file__).resolve().parent / "db.sqlite3")
))

DATA_DIR = PROJECT_ROOT / "data" / "raw"

if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from ml.main import CourseRecommender, SVDCollaborative


# Настройки окружения и публичного доступа
APP_ENV = os.getenv("APP_ENV", "local").strip().lower()

if APP_ENV not in {"local", "production"}:
    raise RuntimeError("APP_ENV должен быть local или production")

API_WRITE_TOKEN = os.getenv("API_WRITE_TOKEN", "")

DEFAULT_CORS_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173"
]

CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "").split(",")
    if origin.strip()
]

if not CORS_ORIGINS and APP_ENV == "local":
    CORS_ORIGINS = DEFAULT_CORS_ORIGINS

if "*" in CORS_ORIGINS:
    raise RuntimeError("CORS_ORIGINS: wildcard не разрешён")

app = FastAPI(title="EduMath API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["*"]
)


# В production записывать данные может только доверенный серверный прокси.
# При отсутствии токена запись запрещена.
def require_write_access(
    token: str | None = Header(default=None, alias="X-Edumath-Write-Token")
):
    if APP_ENV == "local":
        return

    if not API_WRITE_TOKEN or not token or not secrets.compare_digest(
        token.encode("utf-8"), API_WRITE_TOKEN.encode("utf-8")
    ):
        raise HTTPException(
            status_code=403,
            detail="Запись доступна только авторизованным участникам демонстрации"
        )


class Interaction(BaseModel):
    user_id: int = Field(gt=0)
    course_id: int = Field(gt=0)
    weight: float = Field(gt=0, le=1)


# Контентная модель загружается один раз
@lru_cache(maxsize=1)
def get_recommender():
    return CourseRecommender(
        data_dir=DATA_DIR,
        interactions={},
        cf_weight=0.0
    )


# Получаем историю конкретного пользователя
def get_user_history(user_id):
    with sqlite3.connect(DB_PATH) as conn:
        rows = conn.execute(
            "SELECT course_id, weight FROM interactions WHERE user_id = ?",
            (user_id,)
        ).fetchall()

    return [
        (int(course_id), float(weight))
        for course_id, weight in rows
    ]


# Получаем взаимодействия всех пользователей для SVD
def get_all_interactions():
    with sqlite3.connect(DB_PATH) as conn:
        rows = conn.execute("""
            SELECT i.user_id, i.course_id, i.weight
            FROM interactions i
            JOIN courses c ON i.course_id = c.course_id
            ORDER BY i.user_id, i.course_id
        """).fetchall()

    interactions = {}

    for user_id, course_id, weight in rows:
        interactions.setdefault(int(user_id), []).append(
            (int(course_id), float(weight))
        )

    return interactions


# Проверяем наличие данных для коллаборативной модели
def check_collaborative_data(user_id, interactions):
    if len(interactions) < 2:
        raise HTTPException(
            status_code=409,
            detail="Недостаточно пользователей для SVD"
        )

    if user_id not in interactions:
        raise HTTPException(
            status_code=409,
            detail="У пользователя пока нет истории взаимодействий"
        )

    seen = {
        course_id
        for course_id, _ in interactions[user_id]
    }

    other_courses = {
        course_id
        for other_user, history in interactions.items()
        if other_user != user_id
        for course_id, _ in history
    }

    if not seen.intersection(other_courses):
        raise HTTPException(
            status_code=409,
            detail="Недостаточно общих взаимодействий для SVD"
        )

    if not other_courses.difference(seen):
        raise HTTPException(
            status_code=409,
            detail="Недостаточно новых курсов для SVD"
        )


# Получение рекомендаций существующей SVD-модели
def get_svd_recommendations(user_id, interactions):
    model = SVDCollaborative(n_components=20)
    model.fit(interactions)

    scores = model.score(user_id)

    seen = {
        course_id
        for course_id, _ in interactions[user_id]
    }

    candidates = [
        (course_id, score)
        for course_id, score in scores.items()
        if course_id not in seen
    ]

    candidates.sort(key=lambda item: (-item[1], item[0]))

    if not candidates:
        return []

    min_score = min(score for _, score in candidates)
    max_score = max(score for _, score in candidates)

    result = []

    for course_id, score in candidates[:10]:
        if max_score - min_score > 1e-9:
            normalized = (
                (score - min_score) /
                (max_score - min_score)
            )
        else:
            normalized = 0.0

        result.append({
            "course_id": int(course_id),
            "score": round(float(normalized), 4)
        })

    return result


@app.get("/courses")
def get_courses(search: str | None = None, category: str | None = None):
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT * FROM courses ORDER BY course_id"
        ).fetchall()

    result = [dict(row) for row in rows]

    if search:
        result = [
            course for course in result
            if search.lower() in course["title"].lower()
        ]

    if category:
        result = [
            course for course in result
            if category.lower() in (course["category"] or "").lower()
        ]

    return result


@app.get("/recommendations")
def get_recommendations(
    user_id: int,
    algorithm: Literal["content", "svd", "hybrid"] = "content"
):
    history = get_user_history(user_id)

    # Контентный алгоритм
    if algorithm == "content":
        recommender = get_recommender()

        ml_results = recommender.recommend(
            user_id=user_id,
            top_k=10,
            history=history
        )

    else:
        interactions = get_all_interactions()

        check_collaborative_data(
            user_id,
            interactions
        )

        # Коллаборативный алгоритм SVD
        if algorithm == "svd":
            ml_results = get_svd_recommendations(
                user_id,
                interactions
            )

        # Гибридный алгоритм
        else:
            recommender = CourseRecommender(
                data_dir=DATA_DIR,
                interactions=interactions,
                cf_weight=0.4
            )

            ml_results = recommender.recommend(
                user_id=user_id,
                top_k=10,
                history=interactions[user_id]
            )

    if not ml_results:
        return []

    course_ids = [
        item["course_id"]
        for item in ml_results
    ]

    placeholders = ", ".join("?" for _ in course_ids)

    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row

        rows = conn.execute(
            f"SELECT course_id, title, category FROM courses "
            f"WHERE course_id IN ({placeholders})",
            course_ids
        ).fetchall()

    courses_by_id = {
        row["course_id"]: dict(row)
        for row in rows
    }

    recommendations = []

    for item in ml_results:
        course = courses_by_id.get(item["course_id"])

        if course is not None:
            recommendations.append({
                "course_id": course["course_id"],
                "title": course["title"],
                "category": course["category"],
                "score": item["score"]
            })

    return recommendations


@app.post("/interactions", dependencies=[Depends(require_write_access)])
def save_interaction(interaction: Interaction):
    with sqlite3.connect(DB_PATH) as conn:
        course = conn.execute(
            "SELECT course_id FROM courses WHERE course_id = ?",
            (interaction.course_id,)
        ).fetchone()

        if course is None:
            raise HTTPException(
                status_code=404,
                detail="Курс не найден"
            )

        conn.execute("""
            INSERT INTO interactions (user_id, course_id, weight)
            VALUES (?, ?, ?)
            ON CONFLICT(user_id, course_id)
            DO UPDATE SET weight = excluded.weight
        """, (
            interaction.user_id,
            interaction.course_id,
            interaction.weight
        ))

        conn.commit()

    return {
        "status": "saved",
        "user_id": interaction.user_id,
        "course_id": interaction.course_id,
        "weight": interaction.weight
    }
