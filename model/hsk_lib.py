"""Pustaka bersama train_hsk.py, eval_hsk.py, eval_song_level.py (tanpa efek samping saat diimpor)."""
from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "nlp-service"))

from nlp_service.features import FEATURE_NAMES, word_features  # noqa: E402
from nlp_service.resources import Resources  # noqa: E402

DATA = ROOT / "model" / "data"
SERVICE_DATA = ROOT / "nlp-service" / "data"
RESULTS = ROOT / "model" / "results"
SEED = 42


def split_words(words: dict[str, int], seed: int = SEED, test_size: float = 0.2):
    """80/20 stratified per level; tiap kata unik sehingga kata uji pasti tidak ada di data latih."""
    from sklearn.model_selection import train_test_split

    ws = sorted(words)
    tr, te = train_test_split(ws, test_size=test_size, random_state=seed, stratify=[words[w] for w in ws])
    return tr, te


def char_levels_from(train_words: list[str], words: dict[str, int]) -> dict[str, float]:
    """Level karakter = level HSK terkecil dari kata LATIH yang memuatnya (tanpa kata uji → tidak bocor)."""
    best: dict[str, int] = {}
    for w in train_words:
        for c in set(w):
            best[c] = min(best.get(c, 9), words[w])
    return {c: float(v) for c, v in best.items()}


def loo_char_levels(word: str, per_char: dict[str, list[tuple[int, str]]]) -> dict[str, float]:
    """Level karakter untuk satu kata latih TANPA menghitung kata itu sendiri (leave-one-out)."""
    out: dict[str, float] = {}
    for c in set(word):
        lv = [l for l, w in per_char.get(c, []) if w != word]
        if lv:
            out[c] = float(min(lv))
    return out


def build_matrix(words: list[str], res: Resources, loo: dict | None = None) -> np.ndarray:
    rows = [word_features(w, res, loo_char_levels(w, loo) if loo is not None else None) for w in words]
    return np.array(rows, dtype=float)


def index_chars(train_words: list[str], words: dict[str, int]) -> dict[str, list[tuple[int, str]]]:
    idx: dict[str, list[tuple[int, str]]] = defaultdict(list)
    for w in train_words:
        for c in set(w):
            idx[c].append((words[w], w))
    return idx


def metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    from sklearn.metrics import confusion_matrix

    acc = float((y_true == y_pred).mean())
    pm1 = float((np.abs(y_true - y_pred) <= 1).mean())
    tri = lambda a: np.where(a <= 2, 0, np.where(a <= 4, 1, 2))  # noqa: E731  Mudah/Sedang/Sulit
    acc3 = float((tri(y_true) == tri(y_pred)).mean())
    cm = confusion_matrix(y_true, y_pred, labels=list(range(1, 7))).tolist()
    return {"accuracy": acc, "accuracy_pm1": pm1, "accuracy_3class": acc3, "confusion_matrix": cm, "n": int(len(y_true))}


def load_words() -> dict[str, int]:
    p = SERVICE_DATA / "hsk_words.json"
    if not p.exists():
        raise SystemExit(f"{p} tidak ada. Jalankan: python model/fetch_data.py")
    return {k: int(v) for k, v in json.loads(p.read_text(encoding="utf-8")).items()}


__all__ = ["FEATURE_NAMES"]
