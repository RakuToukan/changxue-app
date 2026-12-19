"""Uji asap pipeline latih → simpan → muat → prediksi pada data sintetis kecil (bukan data HSK asli)."""
import random
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
pytest.importorskip("sklearn")

from hsk_lib import char_levels_from, index_chars, loo_char_levels, metrics, split_words  # noqa: E402
from nlp_service.resources import Resources  # noqa: E402


def fake_words(n=300, seed=0):
    rnd = random.Random(seed)
    chars = [chr(0x4E00 + i) for i in range(120)]
    return {"".join(rnd.sample(chars, rnd.randint(1, 3))) + str(i)[:0]: rnd.randint(1, 6) for i in range(n)}


def test_split_has_no_overlap_and_is_stratified():
    words = fake_words()
    tr, te = split_words(words)
    assert not set(tr) & set(te)
    assert abs(len(te) / len(words) - 0.2) < 0.03


def test_char_levels_exclude_test_words():
    words = {"AB": 1, "BC": 5, "CD": 3}
    assert char_levels_from(["AB", "BC"], words) == {"A": 1.0, "B": 1.0, "C": 5.0}
    assert "D" not in char_levels_from(["AB", "BC"], words)


def test_loo_removes_own_label():
    words = {"我": 1, "我们": 2}
    idx = index_chars(["我", "我们"], words)
    assert loo_char_levels("我", idx)["我"] == 2.0   # tanpa kata itu sendiri
    assert "们" not in loo_char_levels("我们", idx)  # hanya ada di kata itu sendiri


def test_metrics_pm1_and_confusion():
    y = np.array([1, 2, 3, 6])
    p = np.array([1, 3, 6, 6])
    m = metrics(y, p)
    assert m["accuracy"] == 0.5 and m["accuracy_pm1"] == 0.75
    assert m["confusion_matrix"][2][5] == 1


def test_train_end_to_end(tmp_path):
    pytest.importorskip("lightgbm")
    from train_hsk import train

    words = {w: l for w, l in fake_words().items()}
    res = Resources(hsk_words=words, strokes={chr(0x4E00 + i): 1 + i % 20 for i in range(120)})
    gbm, out, chars, (tr, te), _ = train(words, res, seed=1, lgb_params={"n_estimators": 20})
    assert out["split"]["train"] == len(tr) and out["split"]["test"] == len(te)
    p = tmp_path / "m.txt"
    gbm.booster_.save_model(str(p))
    from nlp_service.hsk_model import HskClassifier, load_predictor

    res2 = Resources(hsk_words={}, char_levels=chars, strokes=res.strokes)
    clf = HskClassifier(res2, load_predictor(p))
    lv = clf.levels(te[:5])
    assert all(1 <= v <= 6 for v in lv.values())
