import numpy as np
import pytest
from fastapi.testclient import TestClient

from nlp_service.hsk_model import HskClassifier
from nlp_service.llm import LlmError, build_messages, parse_output, schema
from nlp_service.main import build_app
from nlp_service.resources import Resources
from nlp_service.segment import segment_line, to_pinyin
from nlp_service.song_level import category_of, song_level


class FakePredictor:
    """Selalu memilih level 5 dengan peluang 0.9 (kata di luar kamus HSK)."""
    def predict_proba(self, X):
        p = np.full((len(X), 6), 0.02)
        p[:, 4] = 0.9
        return p


class LowConfPredictor:
    def predict_proba(self, X):
        return np.full((len(X), 6), 1 / 6)


class FakeLlm:
    def __init__(self):
        self.calls = []

    async def translate(self, lines, words, with_meanings=True):
        self.calls.append((lines, words))
        return [f"T:{l}" for l in lines], {w: f"arti-{w}" for w in words}

    async def ready(self):
        return True


def make_client(predictor=FakePredictor(), llm=None):
    res = Resources(hsk_words={"我": 1, "你": 1, "爱": 2, "想": 2})
    state = {"res": res, "clf": HskClassifier(res, predictor, 0.4), "llm": llm or FakeLlm(), "max_lines": 5}
    return TestClient(build_app(state)), state


def test_pinyin_and_segment():
    assert to_pinyin("思念") == "sī niàn"
    assert segment_line("我想你, hello 123!") == ["我", "想", "你"]


def test_song_level_rule():
    assert song_level([1] * 9 + [6]) == 1          # 90% token level 1
    assert song_level([1] * 8 + [6, 6]) == 6       # hanya 80% ≤ 5
    assert song_level([]) == 1
    assert [category_of(i) for i in (1, 2, 3, 4, 5, 6)] == ["mudah"] * 2 + ["sedang"] * 2 + ["sulit"] * 2


def test_parse_output_validation():
    ok = '{"translations":["a","b"],"meanings":{"想":"rindu"}}'
    assert parse_output(ok, 2) == (["a", "b"], {"想": "rindu"})
    for bad in ['not json', '{"translations":["a"],"meanings":{}}', '{"translations":[1,2],"meanings":{}}',
                '{"translations":["a","b"],"meanings":[]}']:
        with pytest.raises(ValueError):
            parse_output(bad, 2)


def test_schema_and_messages():
    assert schema(3)["properties"]["translations"]["minItems"] == 3
    msgs = build_messages({"system": "S", "examples": [{"lines": ["x"], "words": ["y"], "output": {"translations": ["z"], "meanings": {}}}]}, ["a"], ["b"])
    assert [m["role"] for m in msgs] == ["system", "user", "assistant", "user"]


def test_probes():
    c, _ = make_client()
    with c:
        assert c.get("/healthz").json() == {"status": "ok"}
        assert c.get("/readyz").status_code == 200
        assert "nlp_model_duration_seconds" in c.get("/metrics").text


def test_readyz_503_without_model():
    c, _ = make_client(predictor=None)
    with c:
        assert c.get("/readyz").status_code == 503


def test_analyze_contract():
    c, _ = make_client()
    with c:
        r = c.post("/v1/analyze", json={"lines": ["我想你", "银河系"]})
    assert r.status_code == 200
    j = r.json()
    t = j["lines"][0]["tokens"]
    assert [x["hanzi"] for x in t] == ["我", "想", "你"]
    assert [x["hsk_level"] for x in t] == [1, 2, 1]          # dari kamus HSK
    assert t[0]["pinyin"] == "wǒ" and t[0]["meaning_id"] is None
    assert any(x["hsk_level"] == 5 for x in j["lines"][1]["tokens"])  # di luar kamus → model
    assert set(j) == {"lines", "song_level", "category", "level_distribution"}
    assert sum(j["level_distribution"].values()) == sum(len(l["tokens"]) for l in j["lines"])


def test_low_confidence_is_hard():
    c, _ = make_client(predictor=LowConfPredictor())
    with c:
        r = c.post("/v1/analyze", json={"lines": ["银河系"]}).json()
    assert all(t["hsk_level"] == 6 for t in r["lines"][0]["tokens"])


def test_analyze_validation_and_limits():
    c, _ = make_client()
    with c:
        assert c.post("/v1/analyze", json={"lines": []}).status_code == 422
        assert c.post("/v1/analyze", json={"lines": ["我"] * 6}).status_code == 413


def test_translate_skips_non_hanzi_lines():
    llm = FakeLlm()
    c, _ = make_client(llm=llm)
    with c:
        r = c.post("/v1/translate", json={"lines": ["我想你", "♪", "我想你吗"]}).json()
    assert r["translations"] == ["T:我想你", None, "T:我想你吗"]
    assert llm.calls[0][0] == ["我想你", "我想你吗"]
    assert r["meanings"]["想"] == "arti-想"


def test_translate_line_and_errors():
    class Boom(FakeLlm):
        async def translate(self, lines, words, with_meanings=True):
            raise LlmError("timeout", "LLM_TIMEOUT")

    c, _ = make_client()
    with c:
        assert c.post("/v1/translate/line", json={"line": "我爱你"}).json() == {"translation": "T:我爱你"}
        assert c.post("/v1/translate/line", json={"line": "abc"}).status_code == 422
    c, _ = make_client(llm=Boom())
    with c:
        r = c.post("/v1/translate", json={"lines": ["我爱你"]})
    assert r.status_code == 504 and r.json()["error"]["code"] == "LLM_TIMEOUT"


async def test_ollama_client_retries_invalid_json_once():
    import httpx
    from nlp_service.llm import OllamaTranslator

    replies = iter(['bukan json', '{"translations":["Halo"],"meanings":{"你好":"halo"}}'])
    seen = []

    def handler(req: httpx.Request) -> httpx.Response:
        body = req.read()
        seen.append(body)
        return httpx.Response(200, json={"message": {"content": next(replies)}, "eval_count": 10, "eval_duration": 1_000_000_000})

    async with httpx.AsyncClient(base_url="http://x", transport=httpx.MockTransport(handler)) as c:
        tr = OllamaTranslator(c, "m", {"system": "S", "examples": []}, 5, 2)
        out = await tr.translate(["你好"], ["你好"])
    assert out == (["Halo"], {"你好": "halo"})
    assert len(seen) == 2 and b'"num_thread":2' in seen[0].replace(b" ", b"")


async def test_ollama_client_gives_up_after_second_bad_output():
    import httpx
    from nlp_service.llm import OllamaTranslator

    handler = lambda req: httpx.Response(200, json={"message": {"content": "{}"}})  # noqa: E731
    async with httpx.AsyncClient(base_url="http://x", transport=httpx.MockTransport(handler)) as c:
        with pytest.raises(LlmError) as e:
            await OllamaTranslator(c, "m", {"system": "S", "examples": []}, 5, None).translate(["你好"], [])
    assert e.value.code == "LLM_BAD_OUTPUT"


async def test_ollama_client_timeout_maps_to_error():
    import httpx
    from nlp_service.llm import OllamaTranslator

    def handler(req):
        raise httpx.ReadTimeout("t")

    async with httpx.AsyncClient(base_url="http://x", transport=httpx.MockTransport(handler)) as c:
        with pytest.raises(LlmError) as e:
            await OllamaTranslator(c, "m", {"system": "S", "examples": []}, 5, None).translate(["你好"], [])
    assert e.value.code == "LLM_TIMEOUT"


def test_token_budget_grows_with_words_and_lines():
    from nlp_service.llm import token_budget

    assert token_budget(1, 20) >= 120 + 24 * 20          # arti 20 kata muat, tidak terpotong
    assert token_budget(10, 60) > token_budget(10, 0) > token_budget(1, 0)


def test_line_mode_has_no_meanings_in_schema_or_examples():
    ex = {"system": "S", "examples": [{"lines": ["x"], "words": ["y"], "output": {"translations": ["z"], "meanings": {"y": "w"}}}]}
    sch = schema(1, with_meanings=False)
    assert list(sch["properties"]) == ["translations"] and sch["required"] == ["translations"]
    msgs = build_messages(ex, ["a"], ["b"], with_meanings=False)
    assert "words" not in msgs[1]["content"] and "meanings" not in msgs[2]["content"] and "words" not in msgs[3]["content"]


def test_traditional_is_converted_to_simplified():
    from nlp_service.segment import to_simplified

    assert to_simplified("讓我們一起為愛怎麼樣") == "让我们一起为爱怎么样"
    assert segment_line("讓我們一起為愛") == segment_line("让我们一起为爱")
    c, _ = make_client()
    with c:
        t = c.post("/v1/analyze", json={"lines": ["我想你"]}).json()["lines"][0]["tokens"]
        t2 = c.post("/v1/analyze", json={"lines": ["我想你"]}).json()["lines"][0]["tokens"]
    assert t == t2


async def test_groq_client_sends_auth_json_mode_and_parses():
    import httpx
    from nlp_service.llm import GroqTranslator

    seen = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        content = '{"translations":["Halo"],"meanings":{"你好":"halo"}}'
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}], "usage": {"completion_tokens": 9}})

    async with httpx.AsyncClient(base_url="http://g", transport=httpx.MockTransport(handler)) as c:
        out = await GroqTranslator(c, "k123", "m", {"system": "S", "examples": []}, 5).translate(["你好"], ["你好"])
    assert out == (["Halo"], {"你好": "halo"})
    req = seen[0]
    body = req.read().decode()
    assert req.url.path == "/chat/completions" and req.headers["authorization"] == "Bearer k123"
    assert '"json_object"' in body and "JSON schema" in body


async def test_groq_rate_limit_is_transient_and_bad_key_is_not():
    import httpx
    from nlp_service.llm import GroqTranslator

    for status, transient in ((429, True), (401, False)):
        handler = lambda req, s=status: httpx.Response(s, json={"error": "x"})  # noqa: E731
        async with httpx.AsyncClient(base_url="http://g", transport=httpx.MockTransport(handler)) as c:
            with pytest.raises(LlmError) as e:
                await GroqTranslator(c, "k", "m", {"system": "S", "examples": []}, 5).translate(["你好"], [])
        assert e.value.transient is transient


async def test_groq_ready_needs_key_and_caches():
    import httpx
    from nlp_service.llm import GroqTranslator

    calls = []
    handler = lambda req: calls.append(req) or httpx.Response(200, json={"data": []})  # noqa: E731
    async with httpx.AsyncClient(base_url="http://g", transport=httpx.MockTransport(handler)) as c:
        assert await GroqTranslator(c, "", "m", {}, 5).ready() is False
        tr = GroqTranslator(c, "k", "m", {}, 5)
        assert await tr.ready() and await tr.ready()
    assert len(calls) == 1


async def test_groq_waits_retry_after_on_minute_rate_limit():
    import httpx
    from nlp_service.llm import GroqTranslator

    replies = iter([
        httpx.Response(429, headers={"retry-after": "7"}, json={"error": {"message": "Rate limit reached ... tokens per minute (TPM)"}}),
        httpx.Response(200, json={"choices": [{"message": {"content": '{"translations":["Halo"]}'}}]}),
    ])
    slept = []

    async def fake_sleep(s):
        slept.append(s)

    async with httpx.AsyncClient(base_url="http://g", transport=httpx.MockTransport(lambda req: next(replies))) as c:
        tr = GroqTranslator(c, "k", "m", {"system": "S", "examples": []}, 60)
        tr.sleep = fake_sleep
        assert await tr.translate(["你好"], [], with_meanings=False) == (["Halo"], {})
    assert slept == [7.5]


async def test_groq_daily_quota_fails_fast_without_waiting():
    import httpx
    from nlp_service.llm import GroqTranslator

    handler = lambda req: httpx.Response(429, json={"error": {"message": "Rate limit reached ... requests per day (RPD)"}})  # noqa: E731
    async with httpx.AsyncClient(base_url="http://g", transport=httpx.MockTransport(handler)) as c:
        tr = GroqTranslator(c, "k", "m", {"system": "S", "examples": []}, 60)
        tr.sleep = None  # tidak boleh dipanggil
        with pytest.raises(LlmError) as e:
            await tr.translate(["你好"], [])
    assert e.value.code == "LLM_RATE_LIMIT" and e.value.transient is False


def test_duration_parser():
    from nlp_service.llm import _duration_s
    assert _duration_s("30.48s") == 30.48 and _duration_s("2m3s") == 123 and _duration_s("450ms") == 0.45
    assert _duration_s("7") == 7 and _duration_s(None) is None and _duration_s("5h2m24s") == 18144
