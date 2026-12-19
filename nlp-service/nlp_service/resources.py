"""Sumber daya leksikal yang dimuat sekali saat startup (bukan per request)."""
from __future__ import annotations

import json
import math
import re
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

import jieba

HAN = re.compile(r"[\u3400-\u9fff]")


def is_han(s: str) -> bool:
    return bool(HAN.search(s))


def _load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def parse_cedict(path: Path) -> dict[str, int]:
    """Jumlah arti per kata (sederhana) dari CC-CEDICT: `Trad Simp [pin yin] /arti1/arti2/`."""
    counts: dict[str, int] = {}
    if not path.exists():
        return counts
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("#") or not line.strip():
            continue
        m = re.match(r"^(\S+) (\S+) \[[^\]]*\] /(.*)/\s*$", line)
        if not m:
            continue
        senses = [s for s in m.group(3).split("/") if s]
        counts[m.group(2)] = counts.get(m.group(2), 0) + len(senses)
    return counts


@dataclass
class Resources:
    hsk_words: dict[str, int] = field(default_factory=dict)      # kata → level 1-6 (HSK 2.0)
    char_levels: dict[str, float] = field(default_factory=dict)  # karakter → level (daftar karakter terpisah)
    strokes: dict[str, int] = field(default_factory=dict)        # karakter → jumlah goresan
    n_meanings: dict[str, int] = field(default_factory=dict)     # kata → jumlah arti CC-CEDICT
    _char_freq: dict[str, float] | None = None

    @classmethod
    def load(cls, data_dir: Path) -> "Resources":
        jieba.dt.tmp_dir = tempfile.gettempdir()  # /tmp di container: satu-satunya tempat tulis (cache jieba)
        jieba.initialize()
        # Muat konverter aksara & frekuensi sekarang: dependensi yang hilang harus membuat startup gagal
        # (pod CrashLoop, terlihat jelas), bukan membuat setiap permintaan 500.
        from .segment import to_simplified

        to_simplified("测试")
        cls.word_zipf("测试")
        return cls(
            hsk_words={k: int(v) for k, v in _load_json(data_dir / "hsk_words.json").items()},
            char_levels={k: float(v) for k, v in _load_json(data_dir / "char_levels.json").items()},
            strokes={k: int(v) for k, v in _load_json(data_dir / "strokes.json").items()},
            n_meanings=parse_cedict(data_dir / "cedict_ts.u8"),
        )

    @staticmethod
    def word_zipf(w: str) -> float:
        """Frekuensi Zipf korpus campuran (wordfreq): lebih akurat daripada kamus frekuensi bawaan jieba."""
        from wordfreq import zipf_frequency

        return zipf_frequency(w, "zh")

    def word_log_freq(self, w: str) -> float:
        return math.log1p(jieba.dt.FREQ.get(w) or 0)

    def char_log_freq(self, c: str) -> float:
        if self._char_freq is None:
            # Frekuensi karakter = jumlah frekuensi semua kata kamus jieba yang memuat karakter itu.
            cf: dict[str, float] = {}
            for word, f in jieba.dt.FREQ.items():
                if not f:
                    continue
                for ch in set(word):
                    cf[ch] = cf.get(ch, 0) + f
            self._char_freq = cf
        return math.log1p(self._char_freq.get(c, 0))
