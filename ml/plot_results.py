"""Строит сравнительный график по evaluation_results.json."""
import json
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parent
with open(ROOT / "evaluation_results.json", encoding="utf-8") as f:
    data = json.load(f)

res = data["results"]
names = [r["name"] for r in res]
prec  = [r["precision@10"] for r in res]
ndcg  = [r["ndcg@10"] for r in res]

x = np.arange(len(names))
w = 0.38

fig, ax = plt.subplots(figsize=(11, 5.5))
b1 = ax.bar(x - w/2, prec, w, label="Precision@10", color="#4C72B0")
b2 = ax.bar(x + w/2, ndcg, w, label="NDCG@10",      color="#DD8452")
ax.bar_label(b1, fmt="%.3f", fontsize=8)
ax.bar_label(b2, fmt="%.3f", fontsize=8)

ax.set_ylabel("Значение метрики")
ax.set_title(f"Сравнение моделей рекомендаций\n"
             f"данные: {data['data_source']}, users={data['n_users']}, "
             f"per_user={data['per_user']}, seed={data['seed']}")
ax.set_xticks(x)
ax.set_xticklabels(names, rotation=15, ha="right")
ax.legend()
ax.grid(True, axis="y", alpha=0.3)
ax.set_ylim(0, max(max(prec), max(ndcg)) * 1.25 + 1e-6)
plt.tight_layout()

out = ROOT / "evaluation_results.png"
plt.savefig(out, dpi=150)
print(f"Сохранено: {out}")
