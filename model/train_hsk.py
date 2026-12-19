"""Latih baseline Logistic Regression dan LightGBM untuk level kata HSK 1-6; catat ke MLflow.

    python model/train_hsk.py [--seed 42]

Keluaran: nlp-service/data/{hsk_lgbm.txt,char_levels.json}, model/data/hsk_split.json,
model/results/hsk_metrics.json.
"""
from __future__ import annotations

import argparse
import json

import lightgbm as lgb
import numpy as np
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

import tracking
from hsk_lib import DATA, FEATURE_NAMES, RESULTS, SERVICE_DATA, SEED, build_matrix, char_levels_from, index_chars, load_words, metrics, split_words
from nlp_service.resources import Resources


def train(words: dict[str, int], res: Resources, seed: int = SEED, lgb_params: dict | None = None):
    tr, te = split_words(words, seed)
    full_chars = char_levels_from(tr, words)
    # Latih: fitur level karakter leave-one-out. Uji: level karakter dari kata latih saja.
    X_tr = build_matrix(tr, res, loo=index_chars(tr, words))
    res.char_levels = full_chars
    X_te = build_matrix(te, res)
    y_tr = np.array([words[w] for w in tr]) - 1
    y_te = np.array([words[w] for w in te])

    lr = make_pipeline(SimpleImputer(strategy="median"), StandardScaler(),
                       LogisticRegression(max_iter=2000, class_weight="balanced", random_state=seed))
    lr.fit(X_tr, y_tr)
    params = {"n_estimators": 400, "learning_rate": 0.05, "num_leaves": 31, "min_child_samples": 10,
              "subsample": 0.8, "subsample_freq": 1, "colsample_bytree": 0.8, "class_weight": "balanced",
              "random_state": seed, "verbose": -1, **(lgb_params or {})}
    gbm = lgb.LGBMClassifier(objective="multiclass", **params)
    gbm.fit(X_tr, y_tr, categorical_feature=[FEATURE_NAMES.index("pos")])
    out = {
        "logreg": metrics(y_te, lr.predict(X_te) + 1),
        "lightgbm": metrics(y_te, gbm.predict(X_te) + 1),
        "feature_importance": dict(zip(FEATURE_NAMES, map(int, gbm.booster_.feature_importance("gain")))),
        "split": {"train": len(tr), "test": len(te)},
    }
    return gbm, out, full_chars, (tr, te), params


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=SEED)
    a = ap.parse_args()
    words = load_words()
    res = Resources.load(SERVICE_DATA)
    gbm, out, chars, (tr, te), params = train(words, res, a.seed)

    SERVICE_DATA.mkdir(parents=True, exist_ok=True)
    DATA.mkdir(parents=True, exist_ok=True)
    RESULTS.mkdir(parents=True, exist_ok=True)
    model_path = SERVICE_DATA / "hsk_lgbm.txt"
    gbm.booster_.save_model(str(model_path))
    (SERVICE_DATA / "char_levels.json").write_text(json.dumps(chars, ensure_ascii=False), encoding="utf-8")
    (DATA / "hsk_split.json").write_text(json.dumps({"seed": a.seed, "train": tr, "test": te}, ensure_ascii=False), encoding="utf-8")
    (RESULTS / "hsk_metrics.json").write_text(json.dumps(out, indent=2), encoding="utf-8")

    for name in ("logreg", "lightgbm"):
        m = out[name]
        print(f"{name:9s} acc={m['accuracy']:.3f}  ±1={m['accuracy_pm1']:.3f}  3kelas={m['accuracy_3class']:.3f}  n={m['n']}")
    print("confusion matrix (baris=asli, kolom=prediksi, level 1-6):")
    for row in out["lightgbm"]["confusion_matrix"]:
        print("  ", row)
    print("feature importance (gain):", out["feature_importance"])

    with tracking.run("train_hsk", {"seed": a.seed, **params, "n_features": len(FEATURE_NAMES)}) as mlf:
        for name in ("logreg", "lightgbm"):
            for k in ("accuracy", "accuracy_pm1", "accuracy_3class"):
                mlf.log_metric(f"{name}_{k}", out[name][k])
        mlf.log_artifact(str(model_path))
        mlf.log_artifact(str(RESULTS / "hsk_metrics.json"))


if __name__ == "__main__":
    main()
