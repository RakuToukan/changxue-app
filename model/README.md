# Dokumentasi model (UAS Artificial Intelligence)

**LightGBM** untuk level kesulitan kata dilatih tim dan dijalankan sendiri di `nlp-service`. Terjemahan sejak 21 Desember 2026 memakai **API Groq** (bawaan `qwen/qwen3.8-27b`, diatur lewat `GROQ_MODEL`). Sebelumnya terjemahan memakai **Qwen3-4B-Instruct-2507** yang dijalankan sendiri di `llm-service` (Ollama); model itu ditinggalkan karena menyerap sekitar 98% waktu impor dan RAM 3 sampai 4 GiB membuat klaster kind tidak stabil di laptop. Semua angka evaluasi terjemahan dan eksperimen sumber daya di repo ini masih berasal dari periode Ollama. Kolom "Hasil" di bawah **belum terisi**: tidak ada angka yang boleh ditulis sebelum skrip evaluasi dijalankan dan tercatat di MLflow.

## Model

| | Terjemahan (dipakai, Groq) | Terjemahan (lama, Ollama) | Terjemahan (pembanding lama) | Klasifikasi level kata |
| --- | --- | --- | --- | --- |
| Nama | `qwen/qwen3.8-27b` lewat Groq | Qwen3-4B-Instruct-2507, kuantisasi Q4_K_M | Qwen2.5-1.5B-Instruct | LightGBM multiclass (baseline: Logistic Regression) |
| Sumber | API Groq (OpenAI-compatible), `https://api.groq.com/openai/v1` | Ollama Library `qwen3:4b-instruct-2507-q4_K_M`; bobot asli di Hugging Face `Qwen/Qwen3-4B-Instruct-2507` | Ollama Library `qwen2.5:1.5b-instruct`; Hugging Face `Qwen/Qwen2.5-1.5B-Instruct` | Dilatih sendiri oleh `model/train_hsk.py` |
| Versi / digest | dikelola Groq, tidak ada digest; ketersediaan model bergantung pada kunci (`GET /models`). `llama-3.3-70b-versatile` ditolak untuk kunci tim (404), sehingga dipilih `qwen/qwen3.8-27b` | **isi digest setelah `ollama pull`** (`ollama show <tag>`) | isi digest | berkas `hsk_lgbm.txt`, run MLflow |
| Lisensi | bobot Qwen; pemakaian tunduk pada syarat layanan Groq (**periksa di halaman model Groq sebelum laporan**) | Apache-2.0 | Apache-2.0 | kode MIT (LightGBM); model milik tim |
| Alasan | Keluarga Qwen yang sama, jauh lebih besar; uji dua baris: 0,6 dtk lewat Groq (Qwen3-4B di host: rata-rata 4,75 dtk/baris). Tidak membebani CPU dan RAM klaster | Mandarin kuat untuk ukuran 4B, muat di CPU dengan Q4 | Lebih cepat; dipakai bila Qwen3-4B melewati p95 5 dtk di 2 vCPU | Fitur tabular kecil; cepat di CPU; mudah dijelaskan (feature importance) |
| Ukuran | tidak di sistem (di server Groq) | ≈ 2,5 GB (verifikasi dengan `ollama list`) | ≈ 1 GB | < 5 MB |
| RAM | 0 di klaster | ≈ 3 GB (requests `llm-service` S1: 2 GiB, limit 3 GiB; **ukur**) | ≈ 1,5 GB | < 100 MB |

Mutu terjemahan Groq (BLEU/chrF pada FLORES-200) **belum diukur**: `model/eval_translate.py` masih memanggil Ollama. Tag, ukuran, dan kebutuhan RAM kolom Ollama di atas adalah perkiraan sebelum model ditarik dan diukur di laptop. Ganti dengan angka terukur.

## Data

| Data | Sumber | Lisensi | Baris | Split |
| --- | --- | --- | --- | --- |
| Daftar kata HSK 2.0 (level 1-6) | `data/hsk-level-1..6.json` milik tim (asal dan lisensi **isi dan verifikasi sebelum laporan**), dikonversi `model/import_hsk.py` | **belum diketahui** | 4.993 kata unik (150/147/298/598/1.300/2.500) | 80/20 stratified per level, seed 42, tiap kata unik sehingga kata uji tidak ada di latih (`model/data/hsk_split.json`) |
| Kamus | CC-CEDICT (MDBG) | CC BY-SA 4.0 | ≈ 120 rb entri | tidak dibagi |
| Jumlah goresan | Unicode Unihan `kTotalStrokes` | Unicode License | ≈ 90 rb karakter | tidak dibagi |
| Uji terjemahan | FLORES-200 devtest, `zho_Hans` → `ind_Latn` | CC BY-SA 4.0 | 200 kalimat pertama | semuanya uji |
| Anotasi level lagu | 30 lagu, dianotasi tim (`model/data/songs_annotated.jsonl`) | milik tim; teks lirik tidak didistribusikan | 30 | semuanya uji |

Jalankan `python model/fetch_data.py` untuk mengunduh. URL belum diuji saat skrip ditulis; bila gagal, perbaiki di skrip dan tabel ini.

**Pencegahan kebocoran.** Level karakter (fitur `char_hsk_max`, `char_hsk_mean`) dihitung hanya dari kata *latih*, dan untuk kata latih memakai leave-one-out supaya label kata itu sendiri tidak ikut menjadi fiturnya. PRD meminta "daftar karakter terpisah"; sumber terbuka yang jelas lisensinya belum dipilih, jadi ini pengganti yang dicatat sebagai penyimpangan.

## Fitur klasifikasi

`zipf_word`, `zipf_char_min`, `zipf_char_mean` (korpus campuran, paket `wordfreq`), `log_freq_word`, `n_chars`, `strokes_total`, `char_freq_min`, `char_freq_mean`, `char_hsk_max`, `char_hsk_mean`, `pos` (jieba.posseg, kategorikal), `n_meanings` (CC-CEDICT). `log_freq_word` dan `char_freq_*` berasal dari kamus frekuensi bawaan jieba; fitur `zipf_*` dari `wordfreq` (data dikemas dalam paket, lisensi CC BY-SA 4.0 untuk datanya, Apache-2.0 untuk kodenya). Menambah `zipf_*` menaikkan akurasi dari 58,7% ke 60,4% pada split yang sama. Definisi tunggal ada di `nlp-service/nlp_service/features.py` dan dipakai latih maupun inferensi.

Kata dalam daftar HSK mendapat label dari daftar itu sendiri (bukan prediksi). Kata di luar daftar diprediksi; bila peluang tertinggi < 0,4, hasilnya level 6 (Sulit). **Level lagu** = level HSK terkecil L yang mencakup ≥ 90% token (`song_level.py`), dipetakan ke Mudah (1-2), Sedang (3-4), Sulit (5-6).

## Menjalankan

Dari root repo, dengan Python 3.11+:

```bash
pip install -e "nlp-service[train,dev]"
export MLFLOW_TRACKING_URI=http://localhost:5001      # server milik Rafif; kosong = tidak dicatat
python model/import_hsk.py                            # data/hsk-level-N.json → hsk_words.json
python model/fetch_data.py                            # CC-CEDICT, goresan, FLORES-200 (sekali)
python model/train_hsk.py                             # latih LR + LightGBM, simpan model
python model/eval_hsk.py                              # evaluasi ulang pada split yang sama
python model/eval_song_level.py                       # butuh model/data/songs_annotated.jsonl
ollama pull qwen3:4b-instruct-2507-q4_K_M && ollama pull qwen2.5:1.5b-instruct
python model/eval_translate.py --model qwen3:4b-instruct-2507-q4_K_M --mode line
python model/eval_translate.py --model qwen2.5:1.5b-instruct --mode line
python model/eval_translate.py --model qwen3:4b-instruct-2507-q4_K_M --mode line --num-thread 2   # H2
```

Uji unit (tanpa Ollama dan tanpa data asli): `pytest nlp-service/tests model/tests`.

## Hasil evaluasi (isi dari run MLflow)

| Metrik | Target PRD | Hasil | Run MLflow |
| --- | --- | --- | --- |
| BLEU Qwen3-4B (FLORES-200, 200 kalimat) | ≥ 20 | belum diukur | |
| BLEU Qwen2.5-1.5B | pembanding | belum diukur | |
| p95 waktu per baris, 2 vCPU | ≤ 5 dtk | belum diukur | |
| Akurasi level kata (6 kelas), LightGBM | ≥ 60% | 60,4% (n=999, seed 42) | [train_hsk](http://127.0.0.1:5001/#/experiments/1/runs/86d2789d463447bda34645f95fd8d6ae), [eval_hsk](http://127.0.0.1:5001/#/experiments/1/runs/dc82366e223544a08647ad06e375b083) |
| Akurasi ±1 level | ≥ 85% | 86,0% | [train_hsk](http://127.0.0.1:5001/#/experiments/1/runs/86d2789d463447bda34645f95fd8d6ae) |
| Akurasi 3 kelas (Mudah/Sedang/Sulit) | pembanding | 79,1% | [train_hsk](http://127.0.0.1:5001/#/experiments/1/runs/86d2789d463447bda34645f95fd8d6ae) |
| Baseline Logistic Regression (6 kelas / ±1) | pembanding | 48,1% / 78,3% | [train_hsk](http://127.0.0.1:5001/#/experiments/1/runs/86d2789d463447bda34645f95fd8d6ae) |
| Akurasi level lagu (30 lagu) | ≥ 70% | belum diukur | |
| Keluaran LLM gagal di-parse saat load test | < 5% | belum diukur | |

Catatan hasil latih: hiperparameter dipilih lewat CV 5-fold di data latih (`num_leaves=7`, `class_weight=None`; `balanced` lebih buruk di CV, 52% lawan 57%), jadi menyimpang dari PRD yang menyebut `balanced`. Model masih condong menebak level 5-6 (kata level 3-4 sering ditebak 5-6). Margin di atas target tipis (0,4 poin; 1 poin untuk ±1) dan dihitung pada satu split.

Bila akurasi 6 level < 60%, laporkan ±1 dan versi 3 kelas (sudah dihitung oleh skrip). Target boleh dikalibrasi setelah baseline hari ke-4; catat perubahannya di laporan.

## Prompt

`model/prompts/translate_v1.json`: system prompt dan dua contoh few-shot, dipakai sama untuk Groq dan Ollama. Pada Ollama keluaran JSON dipaksa lewat parameter `format` (JSON schema dengan jumlah terjemahan = jumlah baris). Groq memakai mode JSON (`response_format: json_object`) yang tidak memeriksa schema, sehingga schema yang sama ditambahkan ke pesan system. Keduanya divalidasi ulang di `nlp-service`; satu kali retry bila tidak valid. Perubahan prompt = berkas versi baru (`translate_v2.json`) dan `--prompt v2` agar hasil lama tetap bisa direproduksi.

## Untuk Aldi dan Rakha

| Hal | Nilai |
| --- | --- |
| Port | 8000 (`uvicorn nlp_service.main:app`) |
| Probe | `/healthz` hidup; `/readyz` 200 bila model LightGBM termuat dan LLM siap (Groq: kunci diterima `GET /models`, hasil disimpan 60 dtk; Ollama: model terdaftar), selain itu 503 |
| Env | `LLM_PROVIDER` (`groq`/`ollama`), `GROQ_API_KEY` (Secret `groq-secret`), `GROQ_MODEL`, `GROQ_URL`, `OLLAMA_URL`, `OLLAMA_MODEL`, `NUM_THREAD`, `MLFLOW_TRACKING_URI`, `HSK_MODEL_ALIAS`, `HSK_MODEL_NAME`, `DATA_DIR`, `PROMPT_PATH`, `TRANSLATE_TIMEOUT` (60), `MAX_LINES` (200), `HSK_LOW_CONFIDENCE` (0,4) |
| Dependensi runtime | lihat `nlp-service/pyproject.toml`; paket `[train]` hanya untuk `model/`, tidak masuk image |
| Startup | memuat kamus jieba, CC-CEDICT, model LightGBM sekali; belum diukur di kind |
| Filesystem | hanya menulis ke `/tmp` (cache jieba); aman untuk `readOnlyRootFilesystem` |
| Kode error | `LLM_TIMEOUT` → HTTP 504; `LLM_UNREACHABLE`, `LLM_5XX` (termasuk Groq 429), `LLM_BAD_OUTPUT` → 502 (worker `api` mengulang job); `LLM_BAD_REQUEST` (Groq 401/403/404) → 400, job langsung gagal dengan `NLP_BAD_REQUEST`; `MODEL_NOT_READY` → 503; baris > `MAX_LINES` → 413 |
| Metrik khusus | `nlp_model_duration_seconds{model="groq"\|"qwen3-4b"\|"hsk-lgbm"}`, `nlp_llm_parse_failures_total`, `nlp_ollama_timeouts_total`, `nlp_llm_tokens_per_second`, plus metrik HTTP dari instrumentator |
