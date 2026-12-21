# ChàngXué

Belajar Mandarin dari lagu YouTube: tempel tautan → lirik LRCLIB → pinyin + level HSK + terjemahan Indonesia → kartu SM-2. Terjemahan memakai LLM yang dijalankan sendiri (Ollama), level kata memakai model LightGBM. Semuanya bisa dijalankan di satu laptop, di Docker Compose, atau di Kubernetes (kind).

## Isi repo

| Folder | Isi |
| --- | --- |
| `app/` | Frontend: Expo (SDK 58) + Expo Router, TanStack Query. Web dan Android |
| `api/` | Express 5 + TypeScript, MongoDB, antrean BullMQ (Redis), `/metrics`, probe, graceful shutdown |
| `nlp-service/` | FastAPI: segmentasi, pinyin, model level kata (LightGBM), pemanggil Ollama |
| `model/` | Skrip data, latih, evaluasi, pencatatan MLflow. Dokumentasi model: [model/README.md](model/README.md) |
| `mlops/` | MLflow, Prometheus, Grafana, DVC. Lihat [mlops/README.md](mlops/README.md) |
| `docker/` | Dockerfile `api`, `web`, `nlp-service`, `llm-service` dan `docker-compose.yml` |
| `k8s/` | Kustomize: `base/` per layanan, `overlays/` (`demo`, `s1`, `s2`, `s2-nt2`, `s3-1x4`, `s3-2x2`), konfigurasi kind |
| `experiments/` | Skrip k6, pengumpul cgroup, analisis, `results/` |
| `docs/` | `demo.md` (urutan demo), `analisis-os.md`, `image-sizes.md` |

Hanya ingin membuka aplikasinya: [docs/jalankan-app.md](docs/jalankan-app.md). Panduan lengkap langkah demi langkah dengan pemeriksaan di tiap tahap: [docs/panduan-menjalankan.md](docs/panduan-menjalankan.md).

## Port dan alamat

| Layanan | Alamat | Dijalankan oleh |
| --- | --- | --- |
| Frontend (Expo dev server) | http://localhost:8081 | `npx expo start --web` |
| Frontend (image `web`) | http://localhost:8080 | Docker Compose |
| API | http://localhost:5000 (Swagger di `/docs`) | `npm run dev` atau Compose |
| nlp-service | http://localhost:8000 (`/healthz`, `/readyz`, `/metrics`) | `uvicorn` atau Compose |
| Ollama (llm-service) | http://localhost:11434 | `ollama serve` atau Compose |
| MongoDB / Redis | 27017 / 6379 | Docker atau layanan lokal |
| MLflow UI | http://localhost:5001 | `mlflow server` atau Compose |
| Prometheus / Grafana | http://localhost:9090 / http://localhost:3000 | `mlops/docker-compose.yml` |

## Prasyarat

| Alat | Versi | Dipakai untuk |
| --- | --- | --- |
| Node.js | 22 | `api/`, `app/` |
| Python | 3.11+ (diuji 3.13) | `nlp-service/`, `model/`, MLflow |
| Docker Desktop | cgroup v2 (WSL2) | MongoDB/Redis, Compose, kind |
| Ollama | 0.40+ | model terjemahan di luar Docker |
| yt-dlp | terbaru, ada di `PATH` | impor lagu oleh `api` (atau set `YTDLP_BIN`) |
| kind, kubectl, make, k6 | v0.33, terbaru, GNU make, v2 | hanya untuk Kubernetes dan eksperimen |

Semua perintah di bawah ditulis untuk PowerShell dan dijalankan dari root repo kecuali disebut lain. RAM Docker/WSL2 minimal 8 GB bila model LLM ikut dijalankan.

## Cara 1: jalankan semuanya di laptop (tanpa Docker untuk aplikasi)

Buka satu terminal per langkah. Urutannya penting: data dan model, lalu LLM, `nlp-service`, `api`, `app`.

### 1. MongoDB dan Redis

Cara paling mudah memakai Docker:

```powershell
docker run -d --name cx-mongo -p 27017:27017 mongo:7
```

```powershell
docker run -d --name cx-redis -p 6379:6379 redis:7-alpine
```

Bila memakai Mongo/Redis sendiri, atur `MONGO_URI` dan `REDIS_URL`. Bawaan `api` untuk mode dev adalah `mongodb://127.0.0.1:27017/changxue` dan `redis://127.0.0.1:6379`.

### 2. MLflow (opsional tetapi disarankan, jalankan sebelum melatih model)

```powershell
pip install mlflow
mlflow server --host 127.0.0.1 --port 5001 --backend-store-uri sqlite:///mlflow.db
```

UI di http://localhost:5001. Skrip `model/` membaca alamatnya dari `model/.env`; buat berkas itu sekali:

```powershell
Set-Content model/.env "MLFLOW_TRACKING_URI=http://127.0.0.1:5001"
```

Tanpa `MLFLOW_TRACKING_URI`, semua skrip tetap jalan dan hanya mencetak peringatan bahwa hasil tidak dicatat. `mlflow.db` dan `mlartifacts/` tidak masuk git.

### 3. Data dan model level kata

```powershell
pip install -e "nlp-service[train,dev]"
python model/import_hsk.py      # data/hsk-level-N.json → nlp-service/data/hsk_words.json
python model/fetch_data.py      # CC-CEDICT, jumlah goresan, FLORES-200 (butuh internet, sekali saja)
python model/train_hsk.py       # latih Logistic Regression + LightGBM, simpan nlp-service/data/hsk_lgbm.txt
python model/eval_hsk.py        # evaluasi ulang pada split yang sama
```

Hasil latih tercatat di eksperimen `changxue-nlp` pada MLflow. Tanpa `nlp-service/data/hsk_lgbm.txt`, `/readyz` mengembalikan 503 dan `/v1/analyze` gagal untuk kata di luar daftar HSK.

### 4. LLM (Ollama)

```powershell
ollama pull qwen3:4b-instruct-2507-q4_K_M
ollama serve
```

Bila Ollama sudah berjalan sebagai aplikasi, lewati `ollama serve`. Unduhan sekitar 2,5 GB. Untuk menjalankan evaluasi terjemahan (BLEU, p95):

```powershell
python model/eval_translate.py --model qwen3:4b-instruct-2507-q4_K_M --mode line
```

### 5. nlp-service

```powershell
python -m uvicorn nlp_service.main:app --host 127.0.0.1 --port 8000
```

Variabel opsional: `OLLAMA_URL` (bawaan `http://127.0.0.1:11434`), `OLLAMA_MODEL`, `MLFLOW_TRACKING_URI` + `HSK_MODEL_ALIAS` bila model level kata diambil dari MLflow Model Registry, bukan berkas lokal. Cek: `curl http://127.0.0.1:8000/readyz` harus 200. Waktu muat pertama beberapa detik (kamus jieba dan CC-CEDICT). Hentikan dengan Ctrl+C; bila proses lama masih memegang port 8000, tutup dulu sebelum memulai ulang.

### 6. api

```powershell
cd api
npm install
npm run dev
```

Alamat default: port 5000, Mongo/Redis/NLP di `127.0.0.1`. Cek `http://localhost:5000/readyz` dan Swagger di `http://localhost:5000/docs`. Tes unit: `npm test`.

### 7. Frontend

```powershell
cd app
npm install
$env:EXPO_PUBLIC_API_URL = "http://localhost:5000"
npx expo start --web
```

Buka http://localhost:8081. Tempel tautan YouTube lewat tombol Tambah lagu; status job tampil bertahap (antre, ambil lirik, analisis, terjemah). Untuk emulator Android, arahkan `EXPO_PUBLIC_API_URL` ke `http://10.0.2.2:5000` dan jalankan `npm run android`. Build web statis: `npm run build:web` (hasil di `app/dist/`; alamat API ditanam saat build).

Aplikasi tidak memakai login: `GUEST_MODE` (default true) memetakan request tanpa token ke satu pengguna bersama. Jangan biarkan `GUEST_MODE=true` pada layanan yang terjangkau orang lain, dan jangan set `OTP_DEV_ECHO=true` di lingkungan bersama.

## Cara 2: Docker Compose (semua layanan sekaligus)

```powershell
cd docker
copy .env.example .env      # isi MONGO_USER, MONGO_PASSWORD, JWT_SECRET, LLM_MODEL
docker compose up --build
```

Isi `LLM_MODEL=qwen3:4b-instruct-2507-q4_K_M`. Compose menjalankan `mongodb`, `redis`, `llm-service` (mengunduh model saat pertama kali, beberapa menit), `nlp-service`, `api`, `web`, dan `mlflow`. Web di http://localhost:8080, API di http://localhost:5000, MLflow di http://localhost:5001. Berhenti: `docker compose down` (tambah `-v` untuk menghapus volume termasuk model).

Satu `.env` mengisi `MONGO_*` dan `JWT_SECRET`; jangan commit berkas itu. Untuk Prometheus dan Grafana, jalankan setelah Compose di atas:

```powershell
cd mlops
make up
```

Prometheus di http://localhost:9090 (target `api` dan `nlp-service`), Grafana di http://localhost:3000 (admin/admin; dashboard `nlp` dan dashboard `api` sudah dipasang otomatis). `mlops/docker-compose.yml` juga memuat MLflow di port 5001, jadi bila Compose utama sudah menjalankan `mlflow`, hentikan salah satunya agar port tidak bentrok.

## Cara 3: Kubernetes (kind)

```bash
make cluster                       # kind 3 node + ingress-nginx + metrics-server
make build WEB_API_URL=http://localhost/api
make load                          # memasukkan image ke node kind
make deploy OVERLAY=demo           # atau s1 | s2 | s2-nt2 | s3-1x4 | s3-2x2
make wait
```

Web di `http://localhost/`, API di `http://localhost/api`, dokumentasi di `http://localhost/api/docs`. Secret dibuat dari `docker/.env` oleh `make secrets`; tidak ada nilai rahasia di manifest. Untuk demo dari perangkat lain, pakai `WEB_API_URL=http://<ip-laptop>/api`. Urutan demo dosen: [docs/demo.md](docs/demo.md). Ukuran image: [docs/image-sizes.md](docs/image-sizes.md).

Catatan dari pelaksanaan nyata (20 Desember 2026):

- Versi yang diuji: kind v0.33.0 dengan node image `kindest/node:v1.37.0`, ingress-nginx v1.12.1, metrics-server v0.9.2 dengan `--kubelet-insecure-tls`. Nilai bawaan di `Makefile` berbeda; ganti dengan `make cluster KIND_NODE_IMAGE=... INGRESS_NGINX_URL=... METRICS_SERVER_URL=...`.
- Image `llm-service` berukuran 8,58 GB. Pada laptop dengan disk sempit, `llm-service` dijalankan sebagai kontainer Docker di jaringan `kind` dan `nlp-service` diarahkan ke sana lewat `OLLAMA_URL`. Pengukuran cgroup tetap sah, tetapi kelas QoS Pod tidak berlaku untuk kontainer itu.
- Image `web`, `docker compose` penuh, workflow GHCR, dan overlay `s3-1x4`/`s3-2x2` belum pernah dijalankan.

## Model dan MLflow

| Tugas | Perintah |
| --- | --- |
| Latih level kata | `python model/train_hsk.py` |
| Evaluasi level kata | `python model/eval_hsk.py` |
| Evaluasi level lagu (butuh 30 lagu anotasi) | `python model/eval_song_level.py` |
| Evaluasi terjemahan | `python model/eval_translate.py --model <tag> --mode line` (tambah `--num-thread 2` untuk H2) |
| Uji unit model dan layanan | `pytest nlp-service/tests model/tests` |
| UI MLflow | `mlflow server --host 127.0.0.1 --port 5001 --backend-store-uri sqlite:///mlflow.db` |

Penjelasan data, fitur, metrik, dan angka hasil ada di [model/README.md](model/README.md). Pipeline DVC (`make repro` di `mlops/`) masih berupa kerangka.

## Eksperimen sumber daya

```bash
experiments/run-scenario-kind.sh      # satu skenario: k6 + pengumpul cgroup
python experiments/analyze_kind.py    # ringkasan p95/p99, throttling, memori
python experiments/hpa_test.py        # uji HPA
python experiments/sigterm_test.py    # uji graceful shutdown
```

Skrip k6 ada di `experiments/k6/` (`translate-guest.js` untuk mode tamu, `mixed.js`, `import.js`). Data hasil ada di `experiments/results/`. Spesifikasi host dan penyimpangan dicatat di laporan.

## Dokumentasi API

`http://localhost:5000/docs` menampilkan semua endpoint dan bisa dicoba langsung. Sumbernya satu berkas ditulis tangan, [api/openapi.yaml](api/openapi.yaml); perbarui bersamaan dengan perubahan endpoint. Aset Swagger UI ikut paket npm, jadi jalan tanpa internet.

## Kontrak `nlp-service` (versi di path)

- `POST /v1/analyze` `{lines: string[]}` → `{lines: [{tokens: [{hanzi, pinyin, hsk_level, meaning_id}]}], song_level, category, level_distribution}`
- `POST /v1/translate` `{lines: string[]}` → `{translations: (string|null)[], meanings: {hanzi: arti}}`
- `POST /v1/translate/line` satu baris; dipakai `POST /translate/line` di `api`
- Timeout di `api`: `/analyze` 10 detik, `/translate` 60 detik. Timeout, jaringan, dan 5xx di-retry 3 kali (backoff eksponensial 2 detik); 4xx langsung `failed`.

## Perilaku `api` untuk manifest

| Hal | Nilai |
| --- | --- |
| Port | `5000` |
| Liveness | `GET /healthz` |
| Readiness | `GET /readyz` (503 bila Mongo/Redis mati atau saat shutdown) |
| Scrape | `GET /metrics` |
| Env | `MONGO_URI`, `REDIS_URL`, `NLP_URL`, `JWT_SECRET`, `WORKER_CONCURRENCY` (2), `SHUTDOWN_TIMEOUT_MS` (25000), `AUDIO_TIMEOUT_MS` (120000), `AUDIO_MAX_MB` (30), `GUEST_MODE` (true), `OTP_DEV_ECHO`, `YTDLP_BIN`, `LRCLIB_URL` |
| Sinyal | SIGTERM → `/readyz` 503 → tutup listener → tunggu job aktif ≤ 25 detik → tutup koneksi → exit 0. Set `terminationGracePeriodSeconds: 30` |
| Container | user `node`, `tini` sebagai PID 1, `yt-dlp` terpasang |

Metrik: `http_request_duration_seconds{method,route,status}`, `http_requests_total`, `http_request_errors_total`, `import_queue_length{state}`, `job_stage_duration_seconds{stage}`, `jobs_finished_total{result}`, ditambah metrik default proses Node. `nlp-service` menambah `nlp_model_duration_seconds`, `nlp_llm_parse_failures_total`, `nlp_ollama_timeouts_total`, `nlp_llm_tokens_per_second`.

Audio klip: saat impor, `api` mengunduh audio YouTube dengan `yt-dlp` (format m4a, tanpa ffmpeg) paralel dengan analisis dan terjemahan, lalu menyimpannya di GridFS (koleksi `audio.*`) agar semua replika melihat berkas yang sama. Kegagalan unduh tidak menggagalkan impor; lagu tetap `ready` tanpa audio, dan menu titik tiga di aplikasi menawarkan "Unduh audio" (job `audio`). `GET /songs/:id/audio` mendukung header Range; tiap baris lirik punya awal dan akhir klip (`time` sampai `end`, maksimal 15 detik). Endpoint audio dipakai langsung oleh pemutar aplikasi, jadi hanya jalan dalam `GUEST_MODE` atau dengan klien yang mengirim header Authorization.

Job aktif yang terputus SIGKILL tidak hilang: lock BullMQ kedaluwarsa dan Pod lain mengambilnya (`maxStalledCount: 3`).

## Masalah umum

| Gejala | Penyebab dan perbaikan |
| --- | --- |
| Impor gagal `NLP_UNREACHABLE` atau `NLP_5XX` | `nlp-service` belum jalan atau belum Ready. Cek `curl http://127.0.0.1:8000/readyz`; mulai ulang `uvicorn` setelah mengubah kode atau memasang paket |
| `ModuleNotFoundError: opencc` | Pasang ulang: `pip install -e "nlp-service[train,dev]"` |
| `LLM_TIMEOUT` atau `LLM_BAD_OUTPUT` | Ollama belum memuat model (muat pertama 30 sampai 80 detik) atau CPU terlalu kecil. Cek `ollama list` dan `ollama ps` |
| `LYRICS_NOT_FOUND` | LRCLIB tidak punya lirik bersinkron untuk lagu itu; coba lagu lain |
| `MLflow tidak aktif (URI kosong ...)` | `MLFLOW_TRACKING_URI` belum diisi; lihat `model/.env` di atas |
| Port 5000 atau 5001 bentrok | Compose utama dan `mlops/docker-compose.yml` sama-sama memuat MLflow; jalankan satu saja |
| `docker` pipe error di Windows | Docker Desktop belum menyala; jalankan dulu lalu cek `docker version` |
| `nlp-service` di-`OOMKilled` di Kubernetes | Limit memori di bawah 416Mi; profil puncak sekitar 354 MiB |

## Penyimpangan dari PRD (sengaja)

1. **Impor mengambil metadata dan lirik di worker, bukan sebelum `202`.** `yt-dlp` dan LRCLIB bisa makan beberapa detik; PRD mewajibkan `202` < 1 detik. `LYRICS_NOT_FOUND` tetap berakhir sebagai job `failed`.
2. **`POST /songs/import` menerima `force: true`** (dipakai k6) untuk mengimpor lagu yang sama berulang; tanpa itu lagu yang sudah ada dibalas `409`.
3. **Porting FlashKu terbatas pada auth.** Lagu, deck, dan SM-2 ditulis baru di MongoDB. Aplikasi Expo ditulis ulang ramping (tanpa Supabase, i18n, notifikasi).
4. **SM-2 per kata unik per lagu**, rating `again|hard|good|easy`.

## Status verifikasi

Sudah dijalankan: typecheck `api` dan `app`, tes unit (5 di `api/`, 17 di `nlp-service/`, 5 di `model/`), alur impor lagu end-to-end di laptop, pelatihan dan evaluasi model dengan MLflow, build dan deploy `api`, `nlp-service`, `llm-service` di kind dengan overlay `s1`, `s2`, `s2-nt2`, uji SIGTERM, HPA, dan load test k6 satu run per skenario.

Belum pernah dijalankan: `docker compose up` penuh, image `web`, workflow `.github/workflows/images.yml`, overlay `s3-1x4` dan `s3-2x2`, `experiments/k6/mixed.js`, `experiments/collect.sh`, pipeline DVC, dan 30 lagu anotasi untuk `eval_song_level.py`. `experiments/k6/songs.json` masih berisi tautan placeholder `REPLACE_*`.
