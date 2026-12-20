# Ukuran image

Diukur dengan `docker images` pada 20 Desember 2026 (build lokal, tag `dev`).

| Image | Ukuran | Catatan |
| --- | --- | --- |
| changxue/api | 460 MB | memenuhi target < 500 MB |
| changxue/nlp-service | 1,02 GB | melebihi target 500 MB: numpy, scipy, LightGBM, wordfreq, kamus jieba, data CC-CEDICT dan model |
| changxue/llm-service | 8,58 GB | basis `ollama/ollama` membawa pustaka GPU; bobot model (2,4 GB) ada di volume, bukan di image |
| changxue/web | belum dibangun | tidak dibutuhkan eksperimen |

Dua kesalahan Dockerfile ditemukan saat build pertama dan sudah diperbaiki: `libgomp1` tidak ada di image `nlp-service` (LightGBM gagal dimuat), dan `docker/llm/pull-model.sh` harus berakhiran LF (`.gitattributes` kini memaksanya).

Catatan: image `llm-service` terlalu besar untuk dimuat ke node kind pada disk terbatas, sehingga pada eksperimen tanggal 20 Desember `llm-service` dijalankan sebagai kontainer Docker di jaringan `kind`, bukan Pod (lihat laporan Subbab 4.1).
