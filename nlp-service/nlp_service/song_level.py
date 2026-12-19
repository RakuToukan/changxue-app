from __future__ import annotations

COVERAGE = 0.9


def category_of(level: int) -> str:
    return "mudah" if level <= 2 else "sedang" if level <= 4 else "sulit"


def song_level(levels: list[int], coverage: float = COVERAGE) -> int:
    """Level HSK terkecil L sehingga minimal `coverage` dari token berlevel ≤ L."""
    if not levels:
        return 1
    total = len(levels)
    for lv in range(1, 7):
        if sum(1 for x in levels if x <= lv) / total >= coverage:
            return lv
    return 6


def distribution(levels: list[int]) -> dict[str, int]:
    d = {str(i): 0 for i in range(1, 7)}
    for x in levels:
        d[str(x)] += 1
    return d
