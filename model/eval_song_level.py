"""Akurasi level lagu terhadap anotasi manual 30 lagu (model/data/songs_annotated.jsonl).

Format per baris JSONL: {"id": "...", "title": "...", "level": 1-6, "lines": ["lirik baris 1", ...]}
`level` = penilaian manual (dua anggota menganotasi terpisah, selisih diselesaikan bersama).

    python model/eval_song_level.py
"""
from __future__ import annotations

import json
import sys

import numpy as np

import tracking
from hsk_lib import DATA, RESULTS, SERVICE_DATA
from nlp_service.hsk_model import HskClassifier, load_predictor
from nlp_service.resources import Resources
from nlp_service.segment import segment_line
from nlp_service.song_level import category_of, song_level


def main() -> None:
    path = DATA / "songs_annotated.jsonl"
    if not path.exists():
        raise SystemExit(f"{path} belum ada. Lihat model/data/songs_annotated.example.jsonl untuk formatnya.")
    songs = [json.loads(l) for l in path.read_text(encoding="utf-8").splitlines() if l.strip()]
    res = Resources.load(SERVICE_DATA)
    clf = HskClassifier(res, load_predictor(SERVICE_DATA / "hsk_lgbm.txt"))
    if not clf.ready:
        raise SystemExit("model HSK belum dilatih: jalankan python model/train_hsk.py")
    gold, pred = [], []
    for s in songs:
        words = [w for line in s["lines"] for w in segment_line(line)]
        lv = clf.levels(words)
        pred.append(song_level([lv[w] for w in words]))
        gold.append(int(s["level"]))
    g, p = np.array(gold), np.array(pred)
    r = {"n": len(g), "accuracy": float((g == p).mean()), "accuracy_pm1": float((abs(g - p) <= 1).mean()),
         "accuracy_category": float(np.mean([category_of(a) == category_of(b) for a, b in zip(g, p)])),
         "per_song": [{"id": s.get("id"), "gold": int(a), "pred": int(b)} for s, a, b in zip(songs, g, p)]}
    (RESULTS / "song_level.json").write_text(json.dumps(r, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"n={r['n']} akurasi={r['accuracy']:.3f} ±1={r['accuracy_pm1']:.3f} kategori={r['accuracy_category']:.3f} (target ≥ 0.70)")
    if r["n"] < 30:
        print(f"[peringatan] hanya {r['n']} lagu; PRD meminta 30.", file=sys.stderr)
    with tracking.run("eval_song_level", {"n_songs": r["n"]}) as mlf:
        for k in ("accuracy", "accuracy_pm1", "accuracy_category"):
            mlf.log_metric(k, r[k])


if __name__ == "__main__":
    main()
