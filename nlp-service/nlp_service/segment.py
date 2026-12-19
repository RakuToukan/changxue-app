from __future__ import annotations

import jieba
from pypinyin import Style, pinyin

from .resources import is_han


_t2s = None


def to_simplified(text: str) -> str:
    """Lirik dari LRCLIB sering beraksara tradisional; daftar HSK, kamus jieba, dan CC-CEDICT (kunci) beraksara
    sederhana. Semua analisis dilakukan pada aksara sederhana."""
    global _t2s
    if _t2s is None:
        from opencc import OpenCC

        _t2s = OpenCC("t2s")
    return _t2s.convert(text)


def segment_line(line: str) -> list[str]:
    """Kata berhuruf Han saja (dalam aksara sederhana); tanda baca dan huruf Latin dibuang."""
    return [w for w in jieba.lcut(to_simplified(line)) if is_han(w)]


def to_pinyin(word: str) -> str:
    """Pinyin bernada per suku kata, dipisah spasi: 思念 → "sī niàn"."""
    return " ".join(s[0] for s in pinyin(word, style=Style.TONE, errors="ignore"))
