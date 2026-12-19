from __future__ import annotations

import jieba
from pypinyin import Style, pinyin

from .resources import is_han


def segment_line(line: str) -> list[str]:
    """Kata berhuruf Han saja; tanda baca dan huruf Latin dibuang."""
    return [w for w in jieba.lcut(line) if is_han(w)]


def to_pinyin(word: str) -> str:
    """Pinyin bernada per suku kata, dipisah spasi: 思念 → "sī niàn"."""
    return " ".join(s[0] for s in pinyin(word, style=Style.TONE, errors="ignore"))
