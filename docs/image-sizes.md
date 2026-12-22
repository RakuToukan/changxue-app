# Ukuran image

Diukur dengan `docker images` (build lokal, tag `dev`). Pengukuran pertama 20 Desember 2026, pengukuran ulang 21 Desember 2026.

| Image | 20 Des | 21 Des | Catatan |
| --- | --- | --- | --- |
| changxue/api | 460 MB | 460 MB | memenuhi target < 500 MB |
| changxue/nlp-service | 1,02 GB | 1,02 GB | melebihi target 500 MB: numpy, scipy, LightGBM, wordfreq, kamus jieba, data CC-CEDICT dan model. Klien Groq memakai `httpx` yang sudah ada, tanpa dependensi baru |
| changxue/web | belum dibangun | 99,9 MB | nginx-unprivileged + Expo web statis |
| changxue/llm-service | 8,58 GB | 260 MB | hanya dipakai overlay eksperimen (Ollama). Build multi-stage membuang pustaka CUDA/MLX (sekitar 4,3 GB) yang tidak terpakai di CPU; bobot model (2,4 GB) tetap di volume |

Sejak terjemahan pindah ke Groq (21 Desember 2026), image yang dipakai demo adalah `api`, `web`, dan `nlp-service`. `llm-service` tidak dimuat ke node kind untuk overlay `demo`.

Dua kesalahan Dockerfile ditemukan saat build pertama dan sudah diperbaiki: `libgomp1` tidak ada di image `nlp-service` (LightGBM gagal dimuat), dan `docker/llm/pull-model.sh` harus berakhiran LF (`.gitattributes` kini memaksanya). Kesalahan ketiga ditemukan 21 Desember: `nlp-service/data/hsk_lgbm.txt` ter-checkout sebagai CRLF sehingga LightGBM gagal mem-parse model dan proses keluar dengan kode 139; `.gitattributes` kini memaksa LF untuk berkas itu.

Catatan eksperimen: pada 20 Desember image `llm-service` (8,58 GB) terlalu besar untuk dimuat ke node kind, sehingga `llm-service` dijalankan sebagai kontainer Docker di jaringan `kind`, bukan Pod (lihat laporan Subbab 4.1).
