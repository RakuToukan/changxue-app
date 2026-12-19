"""BLEU dan waktu per baris pada FLORES-200 devtest (zho_Hans → ind_Latn), memanggil Ollama langsung.

    python model/eval_translate.py --model qwen3:4b-instruct-2507-q4_K_M --n 200
    python model/eval_translate.py --model qwen2.5:1.5b-instruct --n 200      # pembanding

Mode `--mode line` (satu baris per panggilan, ukur p95 untuk target ≤ 5 dtk) atau `--mode batch` (10 baris).
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import statistics
import time

import httpx
import sacrebleu

import tracking
from hsk_lib import DATA, RESULTS, ROOT
from nlp_service.llm import LlmError, OllamaTranslator, load_prompt
from nlp_service.segment import segment_line


def read(path):
    return [l.rstrip("\n") for l in open(path, encoding="utf-8")]


async def run(a) -> dict:
    src = read(DATA / "flores200" / "zho_Hans.devtest")[: a.n]
    ref = read(DATA / "flores200" / "ind_Latn.devtest")[: a.n]
    prompt = load_prompt(ROOT / "model" / "prompts" / f"translate_{a.prompt}.json")
    hyp, times, fails = [], [], 0
    async with httpx.AsyncClient(base_url=a.ollama_url) as c:
        tr = OllamaTranslator(c, a.model, prompt, a.timeout, a.num_thread)
        # Pemanasan: panggilan pertama memuat model ke RAM (bisa > 60 dtk). Tidak ikut diukur.
        t0 = time.perf_counter()
        try:
            await OllamaTranslator(c, a.model, prompt, max(a.timeout, 300), a.num_thread).translate(["你好"], ["你好"])
            print(f"pemanasan selesai {time.perf_counter() - t0:.1f}s (tidak dihitung)")
        except LlmError as e:
            print(f"[peringatan] pemanasan gagal: {e.code}: {e}")
        groups = [[i] for i in range(len(src))] if a.mode == "line" else [list(range(i, min(i + 10, len(src)))) for i in range(0, len(src), 10)]
        out = [""] * len(src)
        for g in groups:
            lines = [src[i] for i in g]
            line_mode = a.mode == "line"  # satu baris = tanpa arti kata, sama seperti /v1/translate/line
            words = [] if line_mode else list(dict.fromkeys(w for l in lines for w in segment_line(l)))[:60]
            t0 = time.perf_counter()
            try:
                res, _ = await tr.translate(lines, words, with_meanings=not line_mode)
                for i, t in zip(g, res):
                    out[i] = t
            except LlmError as e:
                fails += 1
                print(f"[gagal] baris {g[0]}: {e.code}: {e}")
            times.append((time.perf_counter() - t0) / len(g))  # detik per baris (baris gagal dihitung sebesar timeout)
            if len(times) % 20 == 0:
                print(f"  {len(times)}/{len(groups)} selesai, rata-rata {statistics.fmean(times):.2f}s")
        hyp = out
    bleu = sacrebleu.corpus_bleu(hyp, [ref])
    ts = sorted(times)
    p95 = ts[min(len(ts) - 1, int(0.95 * len(ts)))] if ts else 0.0
    return {"model": a.model, "mode": a.mode, "n": len(src), "bleu": bleu.score, "chrf": sacrebleu.corpus_chrf(hyp, [ref]).score,
            "sec_per_line_mean": statistics.fmean(times) if times else 0.0, "sec_per_line_p95": p95,
            "failed_batches": fails, "num_thread": a.num_thread, "hyp_sample": list(zip(src[:5], hyp[:5], ref[:5]))}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default=os.environ.get("OLLAMA_MODEL", "qwen3:4b-instruct-2507-q4_K_M"))
    ap.add_argument("--ollama-url", default=os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434"))
    ap.add_argument("--n", type=int, default=200)
    ap.add_argument("--mode", choices=["line", "batch"], default="line")
    ap.add_argument("--prompt", default="v1")
    ap.add_argument("--timeout", type=float, default=60)
    ap.add_argument("--num-thread", type=int, default=None)
    a = ap.parse_args()
    if not (DATA / "flores200" / "zho_Hans.devtest").exists():
        raise SystemExit("FLORES-200 belum ada. Jalankan: python model/fetch_data.py")
    r = asyncio.run(run(a))
    safe = a.model.replace(":", "_").replace("/", "_")
    (RESULTS / f"translate_{safe}_{a.mode}.json").write_text(json.dumps(r, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"{a.model} [{a.mode}] BLEU={r['bleu']:.2f} chrF={r['chrf']:.1f} rata-rata={r['sec_per_line_mean']:.2f}s p95={r['sec_per_line_p95']:.2f}s gagal={r['failed_batches']}")
    print("target PRD: BLEU ≥ 20, p95 ≤ 5 dtk pada 2 vCPU")
    with tracking.run(f"eval_translate_{safe}", {k: r[k] for k in ("model", "mode", "n", "num_thread")} | {"prompt": a.prompt}) as mlf:
        for k in ("bleu", "chrf", "sec_per_line_mean", "sec_per_line_p95", "failed_batches"):
            mlf.log_metric(k, r[k])


if __name__ == "__main__":
    main()
