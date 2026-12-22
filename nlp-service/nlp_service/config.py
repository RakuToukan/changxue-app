import os
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]


def _int(name: str) -> int | None:
    v = os.environ.get(name, "").strip()
    return int(v) if v else None


class Settings:
    """Semua dari env (PRD Fajar): LLM_PROVIDER, OLLAMA_URL, OLLAMA_MODEL, GROQ_API_KEY, GROQ_MODEL, MLFLOW_TRACKING_URI, HSK_MODEL_ALIAS, NUM_THREAD."""

    def __init__(self) -> None:
        self.ollama_url = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
        self.ollama_model = os.environ.get("OLLAMA_MODEL", "qwen3:4b-instruct-2507-q4_K_M")
        self.num_thread = _int("NUM_THREAD")  # kosong = bawaan Ollama (hipotesis H2)
        # LLM_PROVIDER=groq: terjemahan lewat Groq (GROQ_API_KEY wajib), llm-service tidak dipakai.
        self.llm_provider = os.environ.get("LLM_PROVIDER", "ollama").strip().lower()
        self.groq_api_key = os.environ.get("GROQ_API_KEY", "").strip()
        self.groq_model = os.environ.get("GROQ_MODEL", "qwen/qwen3.8-27b")
        self.groq_url = os.environ.get("GROQ_URL", "https://api.groq.com/openai/v1").rstrip("/")
        self.mlflow_uri = os.environ.get("MLFLOW_TRACKING_URI", "")
        self.hsk_alias = os.environ.get("HSK_MODEL_ALIAS", "")  # mis. "champion" di MLflow Model Registry
        self.hsk_registry_name = os.environ.get("HSK_MODEL_NAME", "hsk-lgbm")
        self.data_dir = Path(os.environ.get("DATA_DIR", REPO / "nlp-service" / "data"))
        self.prompt_path = Path(os.environ.get("PROMPT_PATH", REPO / "model" / "prompts" / "translate_v1.json"))
        self.translate_timeout = float(os.environ.get("TRANSLATE_TIMEOUT", "60"))  # detik per batch
        self.max_lines = int(os.environ.get("MAX_LINES", "200"))
        self.low_confidence = float(os.environ.get("HSK_LOW_CONFIDENCE", "0.4"))  # peluang tertinggi < ini → Sulit (6)


def get_settings() -> Settings:
    return Settings()
