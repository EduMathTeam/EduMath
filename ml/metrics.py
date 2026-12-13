"""Метрики и утилиты для оценки рекомендателя."""
import numpy as np


def precision_at_k(recommended, relevant, k=10):
    """Доля релевантных среди первых k рекомендаций."""
    if not recommended:
        return 0.0
    top = list(recommended)[:k]
    return len(set(top) & set(relevant)) / k


def ndcg_at_k(recommended, grades, k=10):
    """
    NDCG@k с логистическим дисконтом log2(i+2).
    grades: {course_id: relevance_grade}.
    """
    dcg = 0.0
    for i, cid in enumerate(list(recommended)[:k]):
        rel = grades.get(cid, 0.0)
        dcg += rel / np.log2(i + 2)

    ideal_rels = sorted(grades.values(), reverse=True)[:k]
    idcg = sum(r / np.log2(i + 2) for i, r in enumerate(ideal_rels))
    return dcg / idcg if idcg > 0 else 0.0


def make_synthetic_interactions(rec, n_users=50, per_user=8, seed=42):
    """Каждый пользователь фокусируется на одной категории + добирает случайные."""
    rng = np.random.default_rng(seed)
    all_ids = rec.courses["index"].astype(int).values
    cats = rec.courses.groupby("category")["index"].apply(
        lambda s: s.astype(int).tolist()
    ).to_dict()
    cat_names = list(cats.keys())

    interactions = {}
    for u in range(n_users):
        cat = cat_names[rng.integers(len(cat_names))]
        pool = cats[cat]
        picked = list(rng.choice(pool, size=min(per_user, len(pool)),
                                 replace=False)) if pool else []

        remaining = per_user - len(picked)
        if remaining > 0:
            extra = rng.choice(all_ids, size=min(len(all_ids), remaining * 3),
                               replace=False)
            for cid in extra:
                cid = int(cid)
                if cid not in picked:
                    picked.append(cid)
                    if len(picked) >= per_user:
                        break
        interactions[u] = [(int(cid), 1.0) for cid in picked]
    return interactions


def split_train_test(interactions, test_ratio=0.2, seed=42):
    """Делит историю каждого пользователя на train/test."""
    rng = np.random.default_rng(seed)
    train, test = {}, {}
    for u, hist in interactions.items():
        hist = list(hist)
        if len(hist) <= 1:
            train[u], test[u] = hist, []
            continue
        rng.shuffle(hist)
        n_test = max(1, int(round(len(hist) * test_ratio)))
        test[u] = hist[:n_test]
        train[u] = hist[n_test:]
    return train, test
