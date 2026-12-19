"""Unduh data publik ke lokasi yang dipakai service dan skrip evaluasi. Dijalankan SEKALI oleh pengguna:

    python model/fetch_data.py

Sumber dan lisensi dicatat di model/README.md. URL tidak diuji saat skrip ini ditulis: bila ada yang
berubah, perbaiki di sini dan di README. Daftar HSK diturunkan dari satu sumber saja (cek lisensinya
sebelum laporan final).
"""
from __future__ import annotations

import gzip
import io
import json
import re
import tarfile
import urllib.request
import zipfile

from hsk_lib import DATA, SERVICE_DATA

HSK_URL = "https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json"
CEDICT_URL = "https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz"
UNIHAN_URL = "https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip"
FLORES_URL = "https://dl.fbaipublicfiles.com/nllb/flores200_dataset.tar.gz"


def get(url: str) -> bytes:
    print("unduh", url)
    with urllib.request.urlopen(url, timeout=120) as r:
        return r.read()


def hsk_words() -> None:
    """Level HSK 2.0 (6 level lama: tag 'old-N' pada berkas sumber)."""
    data = json.loads(get(HSK_URL))
    out: dict[str, int] = {}
    for e in data:
        lv = [int(t.split("-")[1]) for t in e.get("level", []) if t.startswith("old-")]
        if lv:
            out[e["simplified"]] = min(lv)
    SERVICE_DATA.mkdir(parents=True, exist_ok=True)
    (SERVICE_DATA / "hsk_words.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    print(f"hsk_words.json: {len(out)} kata")


def cedict() -> None:
    (SERVICE_DATA / "cedict_ts.u8").write_bytes(gzip.decompress(get(CEDICT_URL)))


def strokes() -> None:
    z = zipfile.ZipFile(io.BytesIO(get(UNIHAN_URL)))
    out: dict[str, int] = {}
    for line in z.read("Unihan_IRGSources.txt").decode("utf-8").splitlines():
        m = re.match(r"U\+([0-9A-F]+)\tkTotalStrokes\t(\d+)", line)
        if m:
            out[chr(int(m.group(1), 16))] = int(m.group(2))
    (SERVICE_DATA / "strokes.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    print(f"strokes.json: {len(out)} karakter")


def flores() -> None:
    t = tarfile.open(fileobj=io.BytesIO(get(FLORES_URL)), mode="r:gz")
    dest = DATA / "flores200"
    dest.mkdir(parents=True, exist_ok=True)
    for name in ("zho_Hans", "ind_Latn"):
        member = next(m for m in t.getmembers() if m.name.endswith(f"/devtest/{name}.devtest"))
        (dest / f"{name}.devtest").write_bytes(t.extractfile(member).read())
    print("flores200 devtest: zho_Hans, ind_Latn")


if __name__ == "__main__":
    # Daftar HSK memakai data/hsk-level-N.json milik tim (python model/import_hsk.py); hsk_words() hanya cadangan.
    for step in (cedict, strokes, flores):
        step()
