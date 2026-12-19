from prometheus_client import Counter, Gauge, Histogram

# Label model: "qwen3-4b" (terjemahan) dan "hsk-lgbm" (klasifikasi). Dipakai dashboard Rafif.
MODEL_DURATION = Histogram(
    "nlp_model_duration_seconds", "Durasi inferensi per model", ["model"],
    buckets=(0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 3, 5, 8, 13, 21, 34, 60),
)
LLM_PARSE_FAILURES = Counter("nlp_llm_parse_failures_total", "Keluaran LLM yang gagal di-parse atau tidak valid")
LLM_TIMEOUTS = Counter("nlp_ollama_timeouts_total", "Panggilan ke Ollama yang timeout")
LLM_REQUESTS = Counter("nlp_llm_requests_total", "Panggilan terjemahan ke LLM (per batch, termasuk retry)")
LLM_TOKENS_PER_SECOND = Gauge("nlp_llm_tokens_per_second", "Token keluaran per detik pada panggilan Ollama terakhir")
