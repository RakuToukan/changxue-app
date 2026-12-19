"""MLflow tipis: bila MLFLOW_TRACKING_URI diisi dan mlflow terpasang, semua skrip mencatat param, metrik, artefak.
Bila tidak, skrip tetap jalan dan mencetak peringatan (agar bisa dicoba tanpa server MLflow)."""
from __future__ import annotations

import contextlib
import os
import sys



def _load_dotenv() -> None:
    """Baca model/.env (KEY=VALUE per baris) tanpa menimpa variabel yang sudah ada di lingkungan."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
    if not os.path.exists(path):
        return
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip("\"'"))


_load_dotenv()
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
