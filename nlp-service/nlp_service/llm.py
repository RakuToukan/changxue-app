"""Klien Ollama untuk terjemahan. Keluaran dipaksa JSON lewat parameter `format` (JSON schema)."""
from __future__ import annotations

import json
import time
from pathlib import Path

import httpx

from .metrics import LLM_PARSE_FAILURES, LLM_REQUESTS, LLM_TIMEOUTS, LLM_TOKENS_PER_SECOND, MODEL_DURATION

MODEL_LABEL = "qwen3-4b"


class LlmError(Exception):
    def __init__(self, message: str, code: str, transient: bool = True) -> None:
        super().__init__(message)
        self.code, self.transient = code, transient


def schema(n_lines: int, with_meanings: bool = True) -> dict:
    props = {"translations": {"type": "array", "items": {"type": "string"}, "minItems": n_lines, "maxItems": n_lines}}
    if with_meanings:
        props["meanings"] = {"type": "object", "additionalProperties": {"type": "string"}}
    return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}


def token_budget(n_lines: int, n_words: int) -> int:  # n_words = 0 bila tanpa arti kata
    """Batas token keluaran: terjemahan per baris + arti per kata (kunci Hanzi memakai beberapa token)
    + sisa. Batas terlalu kecil memotong JSON di tengah dan menghasilkan LLM_BAD_OUTPUT."""
    return 120 * max(1, n_lines) + 24 * n_words + 128


def load_prompt(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def build_messages(prompt: dict, lines: list[str], words: list[str], with_meanings: bool = True) -> list[dict]:
    """Tanpa arti kata (mode satu baris), contoh few-shot juga hanya berisi terjemahan agar format konsisten."""
    msgs: list[dict] = [{"role": "system", "content": prompt["system"]}]
    for ex in prompt["examples"]:
        user = {"lines": ex["lines"], "words": ex["words"]} if with_meanings else {"lines": ex["lines"]}
        out = ex["output"] if with_meanings else {"translations": ex["output"]["translations"]}
        msgs.append({"role": "user", "content": json.dumps(user, ensure_ascii=False)})
        msgs.append({"role": "assistant", "content": json.dumps(out, ensure_ascii=False)})
    user = {"lines": lines, "words": words} if with_meanings else {"lines": lines}
    msgs.append({"role": "user", "content": json.dumps(user, ensure_ascii=False)})
    return msgs


def parse_output(raw: str, n_lines: int) -> tuple[list[str], dict[str, str]]:
    """Validasi ketat: JSON objek, `translations` berisi tepat n string, `meanings` kamus str→str."""
    try:
        data = json.loads(raw)
        tr, me = data["translations"], data.get("meanings", {})
        if not (isinstance(tr, list) and len(tr) == n_lines and all(isinstance(x, str) for x in tr)):
            raise ValueError(f"translations harus {n_lines} string")
        if not isinstance(me, dict):
            raise ValueError("meanings harus objek")
        return [x.strip() for x in tr], {str(k): str(v).strip() for k, v in me.items() if isinstance(v, (str, int, float))}
    except (ValueError, KeyError, TypeError) as e:
        raise ValueError(str(e)) from e


class OllamaTranslator:
    def __init__(self, client: httpx.AsyncClient, model: str, prompt: dict, timeout: float, num_thread: int | None) -> None:
        self.client, self.model, self.prompt, self.timeout, self.num_thread = client, model, prompt, timeout, num_thread

    async def _chat(self, lines: list[str], words: list[str], with_meanings: bool) -> str:
        options: dict = {"temperature": 0, "num_predict": token_budget(len(lines), len(words) if with_meanings else 0)}
        if self.num_thread:
            options["num_thread"] = self.num_thread
        body = {
            "model": self.model, "stream": False, "keep_alive": "30m",
            "messages": build_messages(self.prompt, lines, words, with_meanings),
            "format": schema(len(lines), with_meanings), "options": options,
        }
        LLM_REQUESTS.inc()
        t0 = time.perf_counter()
        try:
            r = await self.client.post("/api/chat", json=body, timeout=self.timeout)
        except httpx.TimeoutException as e:
            LLM_TIMEOUTS.inc()
            raise LlmError(f"ollama timeout {self.timeout}s", "LLM_TIMEOUT") from e
        except httpx.HTTPError as e:
            raise LlmError(f"ollama tidak terjangkau: {e.__class__.__name__}", "LLM_UNREACHABLE") from e
        finally:
            MODEL_DURATION.labels(model=MODEL_LABEL).observe(time.perf_counter() - t0)
        if r.status_code != 200:
            raise LlmError(f"ollama {r.status_code}: {r.text[:200]}", "LLM_5XX" if r.status_code >= 500 else "LLM_BAD_REQUEST",
                           transient=r.status_code >= 500)
        j = r.json()
        if j.get("eval_count") and j.get("eval_duration"):
            LLM_TOKENS_PER_SECOND.set(j["eval_count"] / (j["eval_duration"] / 1e9))
        return j.get("message", {}).get("content", "")

    async def translate(self, lines: list[str], words: list[str], with_meanings: bool = True) -> tuple[list[str], dict[str, str]]:
        """Satu kali coba ulang jika JSON tidak valid (PRD). Timeout/jaringan tidak di-retry di sini: api yang retry job.
        `with_meanings=False` (mode satu baris): hanya terjemahan, keluaran jauh lebih pendek."""
        last = ""
        for attempt in (1, 2):
            raw = await self._chat(lines, words, with_meanings)
            try:
                return parse_output(raw, len(lines))
            except ValueError as e:
                LLM_PARSE_FAILURES.inc()
                last = str(e)
        raise LlmError(f"keluaran LLM tidak valid setelah 2 percobaan: {last}", "LLM_BAD_OUTPUT")

    async def ready(self) -> bool:
        try:
            r = await self.client.get("/api/tags", timeout=2.0)
            return r.status_code == 200 and any(m.get("name", "").split(":")[0] == self.model.split(":")[0] or m.get("name") == self.model
                                                for m in r.json().get("models", []))
        except (httpx.HTTPError, ValueError):
            return False
