"""Fitur kata untuk klasifikasi level HSK. Dipakai bersama oleh training (model/) dan inferensi,
supaya urutan dan definisi fitur tidak bisa menyimpang."""
from __future__ import annotations

import math

import jieba.posseg as pseg

from .resources import Resources

POS_GROUPS = ["n", "v", "a", "d", "m", "q", "r", "p", "c", "u", "x", "other"]
FEATURE_NAMES = [
    "zipf_word", "zipf_char_min", "zipf_char_mean",
    "log_freq_word", "n_chars", "strokes_total",
    "char_freq_min", "char_freq_mean",
    "char_hsk_max", "char_hsk_mean",
    "pos", "n_meanings",
]
NAN = float("nan")


def pos_group(word: str) -> int:
    flags = [p.flag for p in pseg.cut(word)]
    first = (flags[0] if flags else "x")[:1]
    return POS_GROUPS.index(first) if first in POS_GROUPS else POS_GROUPS.index("other")


def word_features(word: str, res: Resources, char_levels: dict[str, float] | None = None) -> list[float]:
    """`char_levels` menimpa res.char_levels (dipakai training untuk leave-one-out agar label kata tidak bocor)."""
    cl = res.char_levels if char_levels is None else char_levels
    chars = list(word)
    strokes = [res.strokes[c] for c in chars if c in res.strokes]
    cfreq = [res.char_log_freq(c) for c in chars]
    # char_levels: daftar karakter TERPISAH dari daftar kata (bila tidak ada → NaN, ditangani LightGBM).
    clev = [cl[c] for c in chars if c in cl]
    zc = [res.word_zipf(c) for c in chars]
    return [
        res.word_zipf(word),
        min(zc) if zc else NAN,
        sum(zc) / len(zc) if zc else NAN,
        res.word_log_freq(word),
        float(len(chars)),
        float(sum(strokes)) if len(strokes) == len(chars) else NAN,
        min(cfreq) if cfreq else NAN,
        sum(cfreq) / len(cfreq) if cfreq else NAN,
        float(max(clev)) if clev else NAN,
        sum(clev) / len(clev) if clev else NAN,
        float(pos_group(word)),
        float(res.n_meanings.get(word, 0)),
    ]


def is_finite(x: float) -> bool:
    return not (isinstance(x, float) and math.isnan(x))
