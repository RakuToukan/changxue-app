"""Evaluasi ulang model LightGBM tersimpan pada split uji yang sama (bisa dijalankan ulang tanpa melatih).

    python model/eval_hsk.py
"""
from __future__ import annotations

import json

import lightgbm as lgb
import numpy as np

import tracking
from hsk_lib import DATA, RESULTS, SERVICE_DATA, build_matrix, load_words, metrics
from nlp_service.resources import Resources


def main() -> None:
    words = load_words()
    split = json.loads((DATA / "hsk_split.json").read_text(encoding="utf-8"))
    res = Resources.load(SERVICE_DATA)  # char_levels.json hasil latih (hanya dari kata latih)
    booster = lgb.Booster(model_file=str(SERVICE_DATA / "hsk_lgbm.txt"))
    te = split["test"]
    assert not set(te) & set(split["train"]), "kata uji bocor ke data latih"
    pred = np.argmax(booster.predict(build_matrix(te, res)), axis=1) + 1
    m = metrics(np.array([words[w] for w in te]), pred)
    (RESULTS / "hsk_eval.json").write_text(json.dumps(m, indent=2), encoding="utf-8")
    print(f"akurasi={m['accuracy']:.3f}  ±1 level={m['accuracy_pm1']:.3f}  3 kelas={m['accuracy_3class']:.3f}  n={m['n']}")
    for row in m["confusion_matrix"]:
        print("  ", row)
    print("target PRD: akurasi ≥ 0.60, ±1 ≥ 0.85")
    with tracking.run("eval_hsk", {"seed": split["seed"], "n_test": m["n"]}) as mlf:
        for k in ("accuracy", "accuracy_pm1", "accuracy_3class"):
            mlf.log_metric(k, m[k])
        mlf.log_artifact(str(RESULTS / "hsk_eval.json"))


if __name__ == "__main__":
    main()
