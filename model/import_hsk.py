"""Ubah data/hsk-level-N.json (daftar HSK 2.0 per level, milik tim) menjadi nlp-service/data/hsk_words.json.

    python model/import_hsk.py [folder_sumber]      # bawaan: data/
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

from hsk_lib import ROOT, SERVICE_DATA


def main() -> None:
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data"
    words: dict[str, int] = {}
    dup = skipped = 0
    for lv in range(1, 7):
        for e in json.loads((src / f"hsk-level-{lv}.json").read_text(encoding="utf-8")):
            # Varian "A/B" dan keterangan "(…)" dipecah jadi kata terpisah; yang bukan Hanzi dibuang.
            for w in re.split(r"[/／、]", re.sub(r"[（(].*?[）)]", "", e["hanzi"])):
                w = w.strip()
                if not w or not re.fullmatch(r"[\u3400-\u9fff]+", w):
                    skipped += 1
                    continue
                if w in words:
                    dup += 1
                words[w] = min(words.get(w, 9), lv)
    SERVICE_DATA.mkdir(parents=True, exist_ok=True)
    (SERVICE_DATA / "hsk_words.json").write_text(json.dumps(words, ensure_ascii=False), encoding="utf-8")
    print(f"hsk_words.json: {len(words)} kata (duplikat antar level: {dup}, dilewati: {skipped})")
    print("per level:", dict(sorted(Counter(words.values()).items())))


if __name__ == "__main__":
    main()
