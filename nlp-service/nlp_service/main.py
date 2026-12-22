from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager
from typing import Annotated

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from prometheus_fastapi_instrumentator import Instrumentator
from pydantic import BaseModel, Field, StringConstraints

from .config import get_settings
from .hsk_model import HskClassifier, load_predictor
from .llm import MODEL_LABEL as LLM_LABEL, GroqTranslator, LlmError, OllamaTranslator, load_prompt
from .metrics import MODEL_DURATION
from .resources import Resources
from .segment import segment_line, to_pinyin
from .song_level import category_of, distribution, song_level

logging.basicConfig(level=logging.INFO, format='{"ts":"%(asctime)s","lvl":"%(levelname)s","msg":"%(message)s"}')
log = logging.getLogger("nlp_service")

Line = Annotated[str, StringConstraints(max_length=500)]


class LinesIn(BaseModel):
    lines: list[Line] = Field(min_length=1)


class LineIn(BaseModel):
    line: Line = Field(min_length=1)


class Token(BaseModel):
    hanzi: str
    pinyin: str
    hsk_level: int | None
    meaning_id: str | None = None


class LineOut(BaseModel):
    tokens: list[Token]


class AnalyzeOut(BaseModel):
    lines: list[LineOut]
    song_level: int
    category: str
    level_distribution: dict[str, int]


class TranslateOut(BaseModel):
    translations: list[str | None]
    meanings: dict[str, str]


class TranslateLineOut(BaseModel):
    translation: str


def build_app(state: dict | None = None) -> FastAPI:
    """`state` (opsional) menyuntik dependensi untuk tes: resources, classifier, translator."""

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        t0 = time.perf_counter()
        if state is not None:
            app.state.__dict__.update(state)
        else:
            s = get_settings()
            res = Resources.load(s.data_dir)  # kamus dimuat sekali
            app.state.res = res
            app.state.clf = HskClassifier(res, load_predictor(s.data_dir / "hsk_lgbm.txt", s.mlflow_uri, s.hsk_alias, s.hsk_registry_name),
                                          s.low_confidence)
            if s.llm_provider == "groq":
                client = httpx.AsyncClient(base_url=s.groq_url)
                app.state.llm = GroqTranslator(client, s.groq_api_key, s.groq_model, load_prompt(s.prompt_path), s.translate_timeout)
                if not s.groq_api_key:
                    log.warning("LLM_PROVIDER=groq tetapi GROQ_API_KEY kosong: /readyz akan 503")
            else:
                client = httpx.AsyncClient(base_url=s.ollama_url)
                app.state.llm = OllamaTranslator(client, s.ollama_model, load_prompt(s.prompt_path), s.translate_timeout, s.num_thread)
            app.state.http = client
            app.state.max_lines = s.max_lines
        log.info("startup selesai %.2fs; hsk_ready=%s", time.perf_counter() - t0, app.state.clf.ready)
        yield
        if getattr(app.state, "http", None) is not None:
            await app.state.http.aclose()

    app = FastAPI(title="ChàngXué nlp-service", version="1.0.0", lifespan=lifespan)
    Instrumentator(excluded_handlers=["/metrics", "/healthz", "/readyz"]).instrument(app).expose(app, endpoint="/metrics", include_in_schema=False)

    def max_lines(request: Request) -> int:
        return getattr(request.app.state, "max_lines", 200)

    @app.exception_handler(LlmError)
    async def llm_error(_: Request, e: LlmError):
        return JSONResponse(status_code=504 if e.code == "LLM_TIMEOUT" else 502 if e.transient else 400,
                            content={"error": {"code": e.code, "message": str(e)}})

    @app.get("/healthz")
    def healthz():
        return {"status": "ok"}

    @app.get("/readyz")
    async def readyz(request: Request):
        hsk = request.app.state.clf.ready
        llm = await request.app.state.llm.ready()
        body = {"hsk_model": hsk, "llm_service": llm}
        return JSONResponse(status_code=200 if hsk and llm else 503, content=body)

    @app.post("/v1/analyze", response_model=AnalyzeOut)
    def analyze(body: LinesIn, request: Request):
        if len(body.lines) > max_lines(request):
            raise HTTPException(413, {"code": "TOO_MANY_LINES", "message": f"maks {max_lines(request)} baris"})
        res, clf = request.app.state.res, request.app.state.clf
        seg = [segment_line(line) for line in body.lines]
        words = [w for ws in seg for w in ws]
        t0 = time.perf_counter()
        try:
            levels = clf.levels(words)
        except RuntimeError as e:
            raise HTTPException(503, {"code": "MODEL_NOT_READY", "message": str(e)})
        MODEL_DURATION.labels(model="hsk-lgbm").observe(time.perf_counter() - t0)
        lines = [LineOut(tokens=[Token(hanzi=w, pinyin=to_pinyin(w), hsk_level=levels[w]) for w in ws]) for ws in seg]
        all_levels = [levels[w] for w in words]
        sl = song_level(all_levels)
        return AnalyzeOut(lines=lines, song_level=sl, category=category_of(sl), level_distribution=distribution(all_levels))

    async def _translate(request: Request, lines: list[str], with_meanings: bool = True) -> tuple[list[str], dict[str, str]]:
        words = list(dict.fromkeys(w for line in lines for w in segment_line(line)))[:60] if with_meanings else []
        return await request.app.state.llm.translate(lines, words, with_meanings)

    @app.post("/v1/translate", response_model=TranslateOut)
    async def translate(body: LinesIn, request: Request):
        if len(body.lines) > max_lines(request):
            raise HTTPException(413, {"code": "TOO_MANY_LINES", "message": f"maks {max_lines(request)} baris"})
        # Baris tanpa Hanzi (mis. "♪") tidak dikirim ke LLM: hasilnya null.
        idx = [i for i, l in enumerate(body.lines) if segment_line(l)]
        out: list[str | None] = [None] * len(body.lines)
        meanings: dict[str, str] = {}
        if idx:
            tr, meanings = await _translate(request, [body.lines[i] for i in idx])
            for i, t in zip(idx, tr):
                out[i] = t
        return TranslateOut(translations=out, meanings=meanings)

    @app.post("/v1/translate/line", response_model=TranslateLineOut)
    async def translate_line(body: LineIn, request: Request):
        if not segment_line(body.line):
            raise HTTPException(422, {"code": "NO_HANZI", "message": "baris tidak berisi Hanzi"})
        tr, _ = await _translate(request, [body.line], with_meanings=False)
        return TranslateLineOut(translation=tr[0])

    return app


app = build_app()
