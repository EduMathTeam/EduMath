import pandas as pd
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[1]

courses = pd.read_csv(
    DATA_DIR / "raw" / "openedu_courses_full_info.csv"
)

print(courses["certificate"].value_counts(dropna=False))

print("\nПримеры курсов без значения certificate:")
print(
    courses.loc[
        courses["certificate"].isna(),
        ["index", "title", "certificate"]
    ].head(10)
)

print(courses.columns.tolist())

print("\nПримеры курсов с certificate = 1:")
print(
    courses.loc[
        courses["certificate"] == 1,
        ["index", "title", "certificate"]
    ].head(10)
)


print("\nКурсы с certificate = 1:")
print(
    courses.loc[
        courses["certificate"] == 1,
        ["index", "title", "url"]
    ].head(3).to_string(index=False)
)

print("\nКурсы с certificate = NaN:")
print(
    courses.loc[
        courses["certificate"].isna(),
        ["index", "title", "url"]
    ].head(3).to_string(index=False)
)