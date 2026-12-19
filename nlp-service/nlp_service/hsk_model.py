from __future__ import annotations

import logging
from pathlib import Path
from typing import Protocol

import numpy as np

from .features import word_features
from .resources import Resources

log = logging.getLogger("nlp_service.hsk")


class Predictor(Protocol):
    def predict_proba(self, X: np.ndarray) -> np.ndarray: ...


class LgbmPredictor:
    def __init__(self, booster) -> None:  # lightgbm.Booster
        self.booster = booster

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        return np.asarray(self.booster.predict(X))


def load_predictor(path: Path, mlflow_uri: str = "", alias: str = "", name: str = "hsk-lgbm") -> Predictor | None:
    """Urutan: MLflow Model Registry (bila URI dan alias diisi) → berkas lokal → None (readyz = 503)."""
    import lightgbm as lgb

    if mlflow_uri and alias:
        try:
            import mlflow

            mlflow.set_tracking_uri(mlflow_uri)
            local = mlflow.artifacts.download_artifacts(f"models:/{name}@{alias}", dst_path="/tmp/hsk-model")
            for f in Path(local).rglob("*.txt"):
                return LgbmPredictor(lgb.Booster(model_file=str(f)))
        except Exception as e:  # registry mati bukan alasan service tidak start jika ada berkas lokal
            log.warning("gagal memuat dari MLflow (%s); pakai berkas lokal", e)
    if path.exists():
        return LgbmPredictor(lgb.Booster(model_file=str(path)))
    return None


class HskClassifier:
    """Level kata: kamus HSK dulu (label asli), selain itu prediksi LightGBM; peluang < ambang → 6 (Sulit)."""

    def __init__(self, res: Resources, predictor: Predictor | None, low_confidence: float = 0.4) -> None:
        self.res, self.predictor, self.low = res, predictor, low_confidence
        self._cache: dict[str, int] = {}

    @property
    def ready(self) -> bool:
        return self.predictor is not None

    def levels(self, words: list[str]) -> dict[str, int]:
        out: dict[str, int] = {}
        todo: list[str] = []
        for w in dict.fromkeys(words):
            if w in self.res.hsk_words:
                out[w] = self.res.hsk_words[w]
            elif w in self._cache:
                out[w] = self._cache[w]
            else:
                todo.append(w)
        if todo:
            if self.predictor is None:
                raise RuntimeError("model HSK belum dimuat")
            proba = self.predictor.predict_proba(np.array([word_features(w, self.res) for w in todo], dtype=float))
            for w, p in zip(todo, proba):
                lv = int(np.argmax(p)) + 1 if float(np.max(p)) >= self.low else 6
                self._cache[w] = out[w] = lv
        return out
