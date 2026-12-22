"""Klien LLM untuk terjemahan: Ollama lokal (keluaran dipaksa JSON schema lewat `format`) atau Groq (API OpenAI-compatible,
mode JSON). Dipilih lewat env LLM_PROVIDER."""
from __future__ import annotations

import asyncio
import json
import re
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


class _Translator:
    """Validasi dan satu kali coba ulang dipakai bersama; subkelas hanya mengisi `_chat` dan `ready`."""

    async def _chat(self, lines: list[str], words: list[str], with_meanings: bool) -> str:
        raise NotImplementedError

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


class OllamaTranslator(_Translator):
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

    async def ready(self) -> bool:
        try:
            r = await self.client.get("/api/tags", timeout=2.0)
            return r.status_code == 200 and any(m.get("name", "").split(":")[0] == self.model.split(":")[0] or m.get("name") == self.model
                                                for m in r.json().get("models", []))
        except (httpx.HTTPError, ValueError):
            return False


def _duration_s(v: str | None) -> float | None:
    """'30.48s', '2m3.5s', '450ms', '5h2m24s' atau angka detik (retry-after) → detik."""
    if not v:
        return None
    try:
        return float(v)
    except ValueError:
        pass
    parts = re.findall(r"([\d.]+)(ms|h|m|s)", v)
    if not parts:
        return None
    unit = {"h": 3600, "m": 60, "s": 1, "ms": 0.001}
    return sum(float(n) * unit[u] for n, u in parts)


class GroqTranslator(_Translator):
    """Groq lewat API OpenAI-compatible. Mode JSON (`json_object`) tidak memeriksa schema, jadi bentuk keluaran
    disebutkan di pesan system dan tetap divalidasi ketat oleh parse_output."""

    def __init__(self, client: httpx.AsyncClient, api_key: str, model: str, prompt: dict, timeout: float) -> None:
        self.client, self.api_key, self.model, self.prompt, self.timeout = client, api_key, model, prompt, timeout
        self._ready_at = 0.0  # cache hasil cek kunci agar probe 10 detik tidak menghabiskan kuota Groq
        self.sleep = asyncio.sleep  # diganti di tes
        self.max_rate_waits = 3

    def _headers(self) -> dict:
        return {"Authorization": f"Bearer {self.api_key}"}

    async def _chat(self, lines: list[str], words: list[str], with_meanings: bool) -> str:
        msgs = build_messages(self.prompt, lines, words, with_meanings)
        msgs[0] = {"role": "system", "content": msgs[0]["content"]
                   + "\n\nBalas hanya dengan satu objek JSON yang memenuhi JSON schema ini:\n"
                   + json.dumps(schema(len(lines), with_meanings), ensure_ascii=False)}
        body = {
            "model": self.model, "messages": msgs, "temperature": 0,
            "max_tokens": token_budget(len(lines), len(words) if with_meanings else 0),
            "response_format": {"type": "json_object"},
        }
        start = time.perf_counter()
        for wait_no in range(self.max_rate_waits + 1):
            LLM_REQUESTS.inc()
            t0 = time.perf_counter()
            remaining = self.timeout - (t0 - start)
            try:
                r = await self.client.post("/chat/completions", json=body, headers=self._headers(), timeout=max(remaining, 1.0))
            except httpx.TimeoutException as e:
                LLM_TIMEOUTS.inc()
                raise LlmError(f"groq timeout {self.timeout}s", "LLM_TIMEOUT") from e
            except httpx.HTTPError as e:
                raise LlmError(f"groq tidak terjangkau: {e.__class__.__name__}", "LLM_UNREACHABLE") from e
            finally:
                MODEL_DURATION.labels(model="groq").observe(time.perf_counter() - t0)
            if r.status_code != 429:
                break
            # Rate limit. Kuota harian (RPD) habis: menunggu tidak berguna, jadi job langsung gagal dengan pesan jelas.
            # Batas per menit (TPM/RPM): tunggu sesuai retry-after Groq lalu coba lagi, selama masih di dalam timeout,
            # agar api tidak menghabiskan 3 percobaan job dalam beberapa detik (backoff 2 dtk jauh di bawah reset 30 dtk).
            if "per day" in r.text:
                raise LlmError("kuota harian Groq habis untuk model ini; coba lagi setelah reset (lihat x-ratelimit-reset-requests) "
                               f"atau ganti GROQ_MODEL: {r.text[:300]}", "LLM_RATE_LIMIT", transient=False)
            wait = _duration_s(r.headers.get("retry-after")) or _duration_s(r.headers.get("x-ratelimit-reset-tokens")) or 5.0
            wait = min(wait + 0.5, 60.0)
            if wait_no == self.max_rate_waits or (time.perf_counter() - start) + wait >= self.timeout - 5:
                raise LlmError(f"groq 429 (rate limit per menit, tunggu {wait:.0f} dtk): {r.text[:300]}", "LLM_5XX", transient=True)
            await self.sleep(wait)
        if r.status_code != 200:
            # 5xx sementara (api me-retry job); 401/403/404 = kunci salah atau model tidak tersedia, tidak di-retry.
            transient = r.status_code >= 500
            raise LlmError(f"groq {r.status_code}: {r.text[:300]}", "LLM_5XX" if transient else "LLM_BAD_REQUEST", transient=transient)
        j = r.json()
        dur = time.perf_counter() - t0
        if (n := j.get("usage", {}).get("completion_tokens")) and dur > 0:
            LLM_TOKENS_PER_SECOND.set(n / dur)
        return (j.get("choices") or [{}])[0].get("message", {}).get("content", "")

    async def ready(self) -> bool:
        if not self.api_key:
            return False
        if time.monotonic() - self._ready_at < 60:
            return True
        try:
            r = await self.client.get("/models", headers=self._headers(), timeout=5.0)
        except httpx.HTTPError:
            return False
        if r.status_code == 200:
            self._ready_at = time.monotonic()
        return r.status_code == 200
