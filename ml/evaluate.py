"""
Сравнение моделей: content-based, SVD, hybrid.
Train/test split на уровне взаимодействий.
"""
import os
import sys
from pathlib import Path
import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from ml.main import CourseRecommender, SVDCollaborative
from evaluate import (precision_at_k, ndcg_at_k,
                      make_synthetic_interactions, split_train_test)


def build_svd_from_train(train_interactions, courses_df, n_components=20):
    """
    Обучает SVD на train-взаимодействиях.
    Возвращает объект SVDCollaborative или None, если данных недостаточно.
    """
    cf = SVDCollaborative(n_components=n_components)
    cf.fit(train_interactions)
    if not cf.is_fitted():
        print("[SVD] Недостаточно данных для обучения (нет пользователей или айтемов).")
        return None
    print(f"[SVD] Обучен: users={len(cf.user_to_idx)}, items={len(cf.item_to_idx)}, "
          f"k={cf.user_factors.shape[1]}")
    return cf


def recommend_with_svd(rec, cf, user_id, top_k=10, history=None):
    """
    Рекомендации только по SVD (без content-based).
    history используется только для исключения уже просмотренного.
    """
    history = history or rec._history(user_id, None)
    seen = {cid for cid, _ in history}

    if cf is None or not cf.is_fitted() or user_id not in cf.user_to_idx:
        # fallback: popularity, чтобы вернуть top_k
        order = np.argsort(-rec.popularity)
        top_pos = [p for p in order if rec.course_ids[p] not in seen][:top_k]
        return [{
            "course_id": int(rec.courses.iloc[p]["index"]),
            "title": rec.courses.iloc[p]["title"],
            "category": rec.courses.iloc[p]["category"],
            "score": round(float(rec.popularity[p]), 4),
        } for p in top_pos]

    scores_dict = cf.score(user_id)
    # Переводим в массив по позициям курсов
    scores = np.full(len(rec.courses), -np.inf)
    for cid, s in scores_dict.items():
        pos = rec.id_to_pos.get(cid)
        if pos is not None:
            scores[pos] = s

    for cid in seen:
        if cid in rec.id_to_pos:
            scores[rec.id_to_pos[cid]] = -np.inf

    order = np.argsort(-scores)
    top_pos = rec._diversify(order, top_k=top_k)

    return [{
        "course_id": int(rec.courses.iloc[p]["index"]),
        "title": rec.courses.iloc[p]["title"],
        "category": rec.courses.iloc[p]["category"],
        "score": round(float(scores[p]), 4),
    } for p in top_pos]


def recommend_hybrid(rec, cf, user_id, top_k=10, history=None, cf_weight=0.4):
    """
    Гибрид: (1 - cf_weight) * content + cf_weight * SVD.
    Если SVD не обучен — возвращает content-based.
    """
    history = history or rec._history(user_id, None)
    seen = {cid for cid, _ in history}

    user_vec = rec._user_profile(history)
    if user_vec is None:
        content_scores = rec.popularity.copy()
    else:
        content = rec.courses.pipe  # noqa
        from sklearn.metrics.pairwise import cosine_similarity
        content = cosine_similarity(user_vec, rec.matrix).ravel()
        content_scores = 0.85 * content + 0.15 * rec.popularity

    if cf is not None and cf.is_fitted() and user_id in cf.user_to_idx:
        cf_dict = cf.score(user_id)
        cf_scores = np.full(len(rec.courses), 0.0)
        for cid, s in cf_dict.items():
            pos = rec.id_to_pos.get(cid)
            if pos is not None:
                cf_scores[pos] = s
        # min-max нормализация обоих сигналов
        def _mm(x):
            lo, hi = np.nanmin(x), np.nanmax(x)
            if hi - lo < 1e-9:
                return np.zeros_like(x)
            return (x - lo) / (hi - lo)
        scores = (1 - cf_weight) * _mm(content_scores) + cf_weight * _mm(cf_scores)
    else:
        scores = content_scores

    for cid in seen:
        if cid in rec.id_to_pos:
            scores[rec.id_to_pos[cid]] = -np.inf

    order = np.argsort(-scores)
    top_pos = rec._diversify(order, top_k=top_k)

    return [{
        "course_id": int(rec.courses.iloc[p]["index"]),
        "title": rec.courses.iloc[p]["title"],
        "category": rec.courses.iloc[p]["category"],
        "score": round(float(scores[p]), 4),
    } for p in top_pos]


def evaluate_model(name, rec, cf, test, train, top_k=10, hybrid_weight=None):
    precisions, ndcgs = [], []
    for u, test_hist in test.items():
        if not test_hist:
            continue
        train_hist = train[u]
        if name == "SVD":
            recs = recommend_with_svd(rec, cf, u, top_k, train_hist)
        elif name == "Hybrid":
            recs = recommend_hybrid(rec, cf, u, top_k, train_hist, cf_weight=hybrid_weight)
        else:  # content-only
            recs = rec.recommend(user_id=u, top_k=top_k, history=train_hist)

        rec_ids = [r["course_id"] for r in recs]
        relevant_ids = {cid for cid, _ in test_hist}
        grades = {cid: float(w) for cid, w in test_hist}

        precisions.append(precision_at_k(rec_ids, relevant_ids, k=top_k))
        ndcgs.append(ndcg_at_k(rec_ids, grades, k=top_k))

    return {
        "name": name,
        "precision@10": float(np.mean(precisions)),
        "ndcg@10": float(np.mean(ndcgs)),
        "n_users": len(precisions),
    }


def main():
    data_dir = Path(os.getenv("OPENEDU_DATA_DIR", PROJECT_ROOT / "data" / "raw"))
    rec = CourseRecommender(data_dir=data_dir, interactions={})

    # --- 1. Синтетические взаимодействия (если нет реальных) ---
    # ВАЖНО: это демонстрация технологии, а не оценка на реальных пользователях.
    interactions = make_synthetic_interactions(rec, n_users=50, per_user=8)
    train, test = split_train_test(interactions, test_ratio=0.2, seed=42)

    print(f"Train users: {len(train)}, test users: {len(test)}")
    print(f"Train interactions: {sum(len(v) for v in train.values())}, "
          f"test interactions: {sum(len(v) for v in test.values())}")

    # --- 2. Обучение SVD на train ---
    cf = build_svd_from_train(train, rec.courses, n_components=20)

    # --- 3. Сравнение моделей ---
    results = []
    results.append(evaluate_model("Content-based", rec, cf, test, train))
    if cf is not None:
        results.append(evaluate_model("SVD", rec, cf, test, train))
        results.append(evaluate_model("Hybrid (α=0.3)", rec, cf, test, train,
                                       hybrid_weight=0.3))
        results.append(evaluate_model("Hybrid (α=0.5)", rec, cf, test, train,
                                       hybrid_weight=0.5))

    # --- 4. Вывод таблицы ---
    print("\n" + "=" * 70)
    print(f"{'Модель':<20} | {'Precision@10':>12} | {'NDCG@10':>10} | {'Users':>5}")
    print("-" * 70)
    for r in results:
        print(f"{r['name']:<20} | {r['precision@10']:>12.4f} | "
              f"{r['ndcg@10']:>10.4f} | {r['n_users']:>5}")
    print("=" * 70)

    # --- 5. Важное предупреждение о природе данных ---
    print("\n⚠️  Результаты получены на синтетических взаимодействиях.")
    print("   Они демонстрируют работоспособность пайплайна, но НЕ являются")
    print("   оценкой качества на реальных пользователях Openedu.")


if __name__ == "__main__":
    main()
