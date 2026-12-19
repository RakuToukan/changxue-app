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


GRID = [{"num_leaves": nl, "class_weight": cw, "n_estimators": 300, "learning_rate": 0.03}
        for nl in (7, 15, 31) for cw in ("balanced", None)]


def tune(X: np.ndarray, y: np.ndarray, seed: int, grid=GRID, folds: int = 5) -> tuple[dict, list[dict]]:
    """Pilih hiperparameter LightGBM dengan CV stratified di data LATIH saja (data uji tidak disentuh)."""
    from sklearn.model_selection import StratifiedKFold

    base = {"objective": "multiclass", "min_child_samples": 10, "subsample": 0.8, "subsample_freq": 1,
            "colsample_bytree": 0.8, "random_state": seed, "verbose": -1}
    log = []
    for g in grid:
        accs = []
        for a, b in StratifiedKFold(folds, shuffle=True, random_state=seed).split(X, y):
            m = lgb.LGBMClassifier(**base, **g).fit(X[a], y[a], categorical_feature=[FEATURE_NAMES.index("pos")])
            accs.append(float((m.predict(X[b]) == y[b]).mean()))
        log.append({**g, "cv_accuracy": float(np.mean(accs))})
    best = max(log, key=lambda r: r["cv_accuracy"])
    return {k: v for k, v in best.items() if k != "cv_accuracy"}, log


def train(words: dict[str, int], res: Resources, seed: int = SEED, lgb_params: dict | None = None, do_tune: bool = False):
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
    tuning = None
    if do_tune:
        lgb_params, tuning = tune(X_tr, y_tr, seed)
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
        "tuning_cv": tuning,
    }
    return gbm, out, full_chars, (tr, te), params


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=SEED)
    ap.add_argument("--no-tune", action="store_true", help="lewati pemilihan hiperparameter lewat CV")
    a = ap.parse_args()
    words = load_words()
    res = Resources.load(SERVICE_DATA)
    gbm, out, chars, (tr, te), params = train(words, res, a.seed, do_tune=not a.no_tune)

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
    if out["tuning_cv"]:
        print("CV (data latih):", *[f"nl={r['num_leaves']} cw={r['class_weight']} acc={r['cv_accuracy']:.3f}" for r in out["tuning_cv"]], sep="\n  ")
        print("terpilih:", params)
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
