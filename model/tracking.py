"""MLflow tipis: bila MLFLOW_TRACKING_URI diisi dan mlflow terpasang, semua skrip mencatat param, metrik, artefak.
Bila tidak, skrip tetap jalan dan mencetak peringatan (agar bisa dicoba tanpa server MLflow)."""
from __future__ import annotations

import contextlib
import os
import sys

EXPERIMENT = os.environ.get("MLFLOW_EXPERIMENT", "changxue-nlp")


@contextlib.contextmanager
def run(name: str, params: dict):
    uri = os.environ.get("MLFLOW_TRACKING_URI", "")
    try:
        import mlflow
    except ImportError:
        mlflow = None
    if not (uri and mlflow):
        print(f"[peringatan] MLflow tidak aktif (URI kosong atau mlflow belum terpasang): '{name}' tidak dicatat.", file=sys.stderr)
        yield _Null()
        return
    mlflow.set_tracking_uri(uri)
    mlflow.set_experiment(EXPERIMENT)
    with mlflow.start_run(run_name=name):
        mlflow.log_params({k: str(v) for k, v in params.items()})
        yield mlflow


class _Null:
    def __getattr__(self, _):
        return lambda *a, **k: None
