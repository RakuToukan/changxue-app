# ChàngXué

Belajar Mandarin dari lagu YouTube: tempel tautan → lirik LRCLIB → pinyin + level HSK + terjemahan Indonesia → kartu SM-2. Level kata ditentukan model LightGBM yang dilatih tim dan dijalankan sendiri di `nlp-service`. Terjemahan baris lirik dan arti kata memakai LLM lewat API Groq (bawaan `qwen/qwen3.8-27b`). Semuanya bisa dijalankan di satu laptop, di Docker Compose, atau di Kubernetes (kind).

> **Perubahan 21 Desember 2026: terjemahan pindah dari Ollama ke Groq.** Sebelumnya terjemahan memakai Qwen3-4B-Instruct-2507 (Q4_K_M) yang dijalankan sendiri di `llm-service` (Ollama). Model itu menyerap sekitar 98% waktu impor dan butuh 3 sampai 4 GiB RAM, sehingga klaster kind tidak stabil pada laptop dengan VM WSL2 8 GB (control plane kehilangan *leader election*, Docker Engine berhenti merespons). Sekarang `nlp-service` memanggil Groq; `llm-service` tidak lagi dipasang pada overlay `demo` maupun Docker Compose bawaan. Kode Ollama tetap ada (`LLM_PROVIDER=ollama`) dan overlay eksperimen `s1`, `s2`, `s2-nt2`, `s3-*` tetap memakai `llm-service`, karena seluruh data eksperimen sumber daya di `experiments/results/` diambil saat terjemahan masih berjalan di Ollama.

## Isi repo

| Folder | Isi |
| --- | --- |
| `app/` | Frontend: Expo (SDK 58) + Expo Router, TanStack Query. Web dan Android |
| `api/` | Express 5 + TypeScript, MongoDB, antrean BullMQ (Redis), `/metrics`, probe, graceful shutdown |
| `nlp-service/` | FastAPI: segmentasi, pinyin, model level kata (LightGBM), klien LLM (Groq, atau Ollama untuk eksperimen) |
| `model/` | Skrip data, latih, evaluasi, pencatatan MLflow. Dokumentasi model: [model/README.md](model/README.md) |
| `mlops/` | MLflow, Prometheus, Grafana, DVC. Lihat [mlops/README.md](mlops/README.md) |
| `docker/` | Dockerfile `api`, `web`, `nlp-service`, `llm-service` (Ollama, hanya eksperimen) dan `docker-compose.yml` |
| `k8s/` | Kustomize: `base/` per layanan, `monitoring/` (Prometheus + Grafana), `overlays/` (`demo`, `s1`, `s2`, `s2-nt2`, `s3-1x4`, `s3-2x2`), konfigurasi kind, `set-groq-key.ps1` |
| `experiments/` | Skrip k6, pengumpul cgroup, analisis, `results/` |
| `docs/` | `demo.md` (urutan demo), `analisis-os.md`, `image-sizes.md`, panduan menjalankan |

Hanya ingin membuka aplikasinya: [docs/jalankan-app.md](docs/jalankan-app.md). Panduan lengkap langkah demi langkah dengan pemeriksaan di tiap tahap: [docs/panduan-menjalankan.md](docs/panduan-menjalankan.md).

## Arsitektur singkat

```
pengguna ─► Ingress NGINX ─┬─ /          ─► web (nginx, Expo web statis)
                           ├─ /api/*     ─► api ─┬─► MongoDB (lagu, job, deck, kartu)
                           │                     ├─► Redis (antrean BullMQ)
                           │                     └─► nlp-service ─┬─ LightGBM (level HSK, di dalam Pod)
                           │                                      └─► Groq API (terjemahan, HTTPS keluar klaster)
                           ├─ /grafana   ─► Grafana
                           └─ /prometheus ─► Prometheus (scrape api dan nlp-service)
```

Komponen AI yang dijalankan sendiri di klaster adalah model LightGBM (dimuat sekali saat `nlp-service` start). Groq hanya dipakai untuk terjemahan; bila Groq tidak terjangkau, analisis kata, pinyin, dan level HSK tetap jalan, tetapi tahap terjemahan impor gagal dan diulang oleh worker.

## Port dan alamat

| Layanan | Alamat | Dijalankan oleh |
| --- | --- | --- |
| Frontend (Expo dev server) | http://localhost:8081 | `npx expo start --web` |
| Frontend (image `web`) | http://localhost:8080 | Docker Compose |
| API | http://localhost:5000 (Swagger di `/docs`) | `npm run dev` atau Compose |
| nlp-service | http://localhost:8000 (`/healthz`, `/readyz`, `/metrics`, `/docs`) | `uvicorn` atau Compose |
| MongoDB / Redis | 27017 / 6379 | Docker atau layanan lokal |
| MLflow UI | http://localhost:5001 | `mlflow server` atau Compose |
| Prometheus / Grafana (Compose) | http://localhost:9090 / http://localhost:3000 | `mlops/docker-compose.yml` |
| Kubernetes (kind) | http://localhost/ (web), `/api/`, `/api/docs/`, `/grafana/`, `/prometheus/` | `make deploy OVERLAY=demo` |

## Prasyarat

| Alat | Versi | Dipakai untuk |
| --- | --- | --- |
| Node.js | 22 | `api/`, `app/` |
| Python | 3.11+ (diuji 3.13) | `nlp-service/`, `model/`, MLflow |
| Docker Desktop | cgroup v2 (WSL2) | MongoDB/Redis, Compose, kind |
| Kunci API Groq | dari https://console.groq.com/keys | terjemahan |
| yt-dlp | terbaru, ada di `PATH` | impor lagu oleh `api` (atau set `YTDLP_BIN`) |
| kind, kubectl, make, k6 | v0.33, terbaru, GNU make, v2 | hanya untuk Kubernetes dan eksperimen |

Semua perintah di bawah ditulis untuk PowerShell dan dijalankan dari root repo kecuali disebut lain. `make` di Windows: `winget install ezwinports.make`.

### Menyimpan kunci Groq tanpa menulis berkas

Kunci tidak perlu ditulis ke `.env`. Di PowerShell, isi variabel lingkungan untuk sesi terminal itu saja (ketikan tidak tampil):

```powershell
$env:GROQ_API_KEY = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString 'GROQ API key')).Password
```

Variabel ini dibaca oleh `nlp-service` (Cara 1) dan oleh `docker compose` (Cara 2), dan hilang saat terminal ditutup. Untuk Kubernetes, kunci disimpan sebagai Secret dengan `make groq-key` (Cara 3). Jangan commit kunci ke repo.

## Cara 1: jalankan semuanya di laptop (tanpa Docker untuk aplikasi)

Buka satu terminal per langkah. Urutannya penting: data dan model, lalu `nlp-service`, `api`, `app`.

### 1. MongoDB dan Redis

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

`hsk_lgbm.txt` harus berakhiran baris LF. Dengan `core.autocrlf=true` di Windows, git dulu mengubahnya ke CRLF dan LightGBM gagal memuat model (`nlp-service` keluar dengan kode 139). `.gitattributes` kini memaksa LF untuk `nlp-service/data/*.txt`; bila berkas lama masih CRLF, hapus lalu `git checkout -- nlp-service/data/hsk_lgbm.txt`.

### 4. nlp-service

Isi `GROQ_API_KEY` di terminal ini (lihat [Menyimpan kunci Groq](#menyimpan-kunci-groq-tanpa-menulis-berkas)), lalu:

```powershell
$env:LLM_PROVIDER = "groq"
python -m uvicorn nlp_service.main:app --host 127.0.0.1 --port 8000
```

Cek: `curl http://127.0.0.1:8000/readyz` harus 200 dengan `{"hsk_model":true,"llm_service":true}`. `llm_service: false` berarti kunci Groq kosong atau ditolak. Hentikan dengan Ctrl+C; bila proses lama masih memegang port 8000, tutup dulu sebelum memulai ulang.

Variabel `nlp-service`:

| Variabel | Bawaan | Keterangan |
| --- | --- | --- |
| `LLM_PROVIDER` | `ollama` di kode; `groq` di Compose dan overlay `demo` | `groq` atau `ollama` |
| `GROQ_API_KEY` | kosong | wajib untuk `groq`; tanpa kunci `/readyz` 503 |
| `GROQ_MODEL` | `qwen/qwen3.8-27b` | harus tersedia untuk kunci Anda; daftar: `GET https://api.groq.com/openai/v1/models` |
| `GROQ_URL` | `https://api.groq.com/openai/v1` | |
| `OLLAMA_URL`, `OLLAMA_MODEL`, `NUM_THREAD` | | hanya untuk `LLM_PROVIDER=ollama` (eksperimen) |
| `MLFLOW_TRACKING_URI`, `HSK_MODEL_ALIAS` | kosong | ambil model level kata dari MLflow Model Registry, bukan berkas lokal |
| `TRANSLATE_TIMEOUT` | 60 | detik per panggilan terjemahan |

Groq dipanggil lewat API OpenAI-compatible dengan `temperature` 0 dan mode JSON (`response_format: json_object`). Bentuk keluaran (JSON schema dengan jumlah terjemahan sama dengan jumlah baris) disebutkan di pesan system lalu divalidasi ketat; keluaran tidak valid diulang satu kali. Galat 5xx dianggap sementara sehingga job diulang oleh `api`; 401/403/404 (kunci salah atau model tidak tersedia) tidak diulang.

Kuota Groq tingkat gratis (diukur 21 Desember 2026 dari header `x-ratelimit-*`, sama untuk `qwen/qwen3.8-27b`, `openai/gpt-oss-120b`, dan `openai/gpt-oss-20b`): **100 permintaan per hari dan 8.000 token per menit per model**. Satu lagu 40 baris memakai sekitar 4 permintaan terjemahan, jadi kuota harian cukup untuk sekitar 20 sampai 25 lagu. Saat 429 karena batas per menit, `nlp-service` menunggu sesuai `retry-after` (biasanya sekitar 30 detik) lalu mencoba lagi, hingga 3 kali selama masih di dalam `TRANSLATE_TIMEOUT`. Saat kuota harian habis, job langsung gagal (`LLM_RATE_LIMIT`, tampil sebagai `NLP_BAD_REQUEST`) tanpa membuang percobaan; ganti `GROQ_MODEL` ke model lain (kuota terpisah per model) atau tunggu reset. Overlay `demo` memakai `TRANSLATE_TIMEOUT=100`, `TRANSLATE_TIMEOUT_MS=120000` di `api`, dan `WORKER_CONCURRENCY=1` agar dua impor tidak berebut kuota per menit. Pemeriksaan kunci untuk `/readyz` disimpan 60 detik agar probe tidak menghabiskan kuota.

### 5. api

```powershell
cd api
npm install
npm run dev
```

Alamat default: port 5000, Mongo/Redis/NLP di `127.0.0.1`. Cek `http://localhost:5000/readyz` dan Swagger di `http://localhost:5000/docs`. Tes unit: `npm test`.

### 6. Frontend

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
copy .env.example .env      # isi MONGO_USER, MONGO_PASSWORD, JWT_SECRET
```

Isi `GROQ_API_KEY` di terminal (lihat [Menyimpan kunci Groq](#menyimpan-kunci-groq-tanpa-menulis-berkas)) atau tambahkan baris `GROQ_API_KEY=...` ke `docker/.env`, lalu:

```powershell
docker compose up --build
```

Compose menjalankan `mongodb`, `redis`, `nlp-service` (Groq), `api`, `web`, dan `mlflow`. Web di http://localhost:8080, API di http://localhost:5000, MLflow di http://localhost:5001. Berhenti: `docker compose down` (tambah `-v` untuk menghapus volume).

Mengulang eksperimen dengan Ollama lokal (butuh RAM tambahan 3 sampai 4 GB dan unduhan model sekitar 2,5 GB):

```powershell
$env:LLM_PROVIDER = "ollama"
docker compose --profile ollama up --build
```

Untuk Prometheus dan Grafana di Compose, jalankan setelah Compose di atas:

```powershell
cd mlops
make up
```

Prometheus di http://localhost:9090 (target `api` dan `nlp-service`), Grafana di http://localhost:3000 (admin/admin; dashboard `nlp` dan `api` dipasang otomatis). `mlops/docker-compose.yml` juga memuat MLflow di port 5001, jadi bila Compose utama sudah menjalankan `mlflow`, hentikan salah satunya agar port tidak bentrok.

## Cara 3: Kubernetes (kind)

Jalankan dari root repo, di PowerShell atau Git Bash. Docker Desktop harus menyala.

```powershell
make cluster                                  # kind 3 node + ingress-nginx + metrics-server (lewati bila sudah ada)
make build WEB_API_URL=http://localhost/api
make load SERVICES="api web nlp-service"      # image ke node kind
make deploy OVERLAY=demo                      # aplikasi + Prometheus + Grafana, tanpa llm-service
make groq-key                                 # minta kunci Groq (tersembunyi) → Secret groq-secret, restart nlp-service
make wait
```

| Alamat | Isi |
| --- | --- |
| http://localhost/ | aplikasi web |
| http://localhost/api/docs/ | Swagger API |
| http://localhost/grafana/ | Grafana (admin/admin, atau `GRAFANA_ADMIN_PASSWORD` di `docker/.env`); folder dashboard ChangXue |
| http://localhost/prometheus/ | Prometheus; target ditemukan lewat Endpoints, jadi setiap replika HPA ikut di-scrape |

Secret `mongodb-secret`, `api-secret`, dan `grafana-secret` dibuat dari `docker/.env` oleh `make secrets` (otomatis dijalankan `make deploy`); `groq-secret` dibuat oleh `make groq-key` ([k8s/set-groq-key.ps1](k8s/set-groq-key.ps1)) langsung dari ketikan, tanpa berkas. Tidak ada nilai rahasia di manifest. Untuk demo dari perangkat lain, pakai `WEB_API_URL=http://<ip-laptop>/api`. Urutan demo dosen: [docs/demo.md](docs/demo.md). Ukuran image: [docs/image-sizes.md](docs/image-sizes.md).

Overlay:

| Overlay | Terjemahan | Kegunaan |
| --- | --- | --- |
| `demo` | Groq | demonstrasi; `llm-service` tidak dipasang; Prometheus dan Grafana ikut terpasang |
| `s1`, `s2`, `s2-nt2`, `s3-1x4`, `s3-2x2` | Ollama (`llm-service`) | mengulang eksperimen sumber daya Bab IV; butuh `make load` dengan `llm-service` |

Bila sebelumnya overlay eksperimen pernah diterapkan, hapus sisa `llm-service` sebelum demo agar RAM tidak habis: `kubectl -n changxue delete deploy/llm-service svc/llm-service hpa/llm-service --ignore-not-found`. PVC `llm-models` (bobot model) dibiarkan.

Catatan dari pelaksanaan nyata:

- Versi yang diuji: kind v0.33.0 dengan node image `kindest/node:v1.37.0`, ingress-nginx v1.12.1, metrics-server v0.9.2 dengan `--kubelet-insecure-tls`. Nilai bawaan di `Makefile` berbeda; ganti dengan `make cluster KIND_NODE_IMAGE=... INGRESS_NGINX_URL=... METRICS_SERVER_URL=...`.
- VM WSL2 8 GB tidak cukup untuk tiga node kind ditambah `llm-service` (Ollama) dan Prometheus/Grafana: scheduler dan controller-manager restart berulang (`Leaderelection lost`), lalu Docker Engine berhenti merespons. Dengan Groq, beban terbesar itu hilang dari klaster.
- `make cgroup-check` dulu salah melapor "bukan cgroup v2" di Windows karena MSYS mengubah path `/sys/fs/cgroup` dan `stat` busybox tidak mengenal nama `cgroup2fs`; kini memeriksa magic number `63677270`.
- Image `llm-service` kini 260 MB (sebelumnya 8,58 GB): build multi-stage membuang pustaka CUDA/MLX yang tidak dipakai di CPU.
- Workflow GHCR dan overlay `s3-1x4`/`s3-2x2` belum pernah dijalankan.

## Model dan MLflow

| Tugas | Perintah |
| --- | --- |
| Latih level kata | `python model/train_hsk.py` |
| Evaluasi level kata | `python model/eval_hsk.py` |
| Evaluasi level lagu (butuh 30 lagu anotasi) | `python model/eval_song_level.py` |
| Evaluasi terjemahan Ollama (data Bab IV) | `python model/eval_translate.py --model <tag> --mode line` (tambah `--num-thread 2` untuk H2) |
| Uji unit model dan layanan | `pytest nlp-service/tests model/tests` |
| UI MLflow | `mlflow server --host 127.0.0.1 --port 5001 --backend-store-uri sqlite:///mlflow.db` |

`model/eval_translate.py` masih memanggil Ollama; mutu terjemahan Groq (BLEU/chrF pada FLORES-200) belum diukur. Penjelasan data, fitur, metrik, dan angka hasil ada di [model/README.md](model/README.md). Pipeline DVC (`make repro` di `mlops/`) masih berupa kerangka.

## Eksperimen sumber daya

```bash
experiments/run-scenario-kind.sh      # satu skenario: k6 + pengumpul cgroup
python experiments/analyze_kind.py    # ringkasan p95/p99, throttling, memori
python experiments/hpa_test.py        # uji HPA
python experiments/sigterm_test.py    # uji graceful shutdown
```

Skrip k6 ada di `experiments/k6/` (`translate-guest.js` untuk mode tamu, `mixed.js`, `import.js`). Data hasil ada di `experiments/results/` dan semuanya diambil dengan `llm-service` (Ollama) sebagai mesin terjemahan pada 20 Desember 2026. Dengan Groq, waktu inferensi tidak lagi dihitung terhadap cgroup klaster, sehingga skenario `s1` sampai `s3` hanya bermakna bila dijalankan dengan `LLM_PROVIDER=ollama` (bawaan overlay tersebut).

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

Metrik: `http_request_duration_seconds{method,route,status}`, `http_requests_total`, `http_request_errors_total`, `import_queue_length{state}`, `job_stage_duration_seconds{stage}`, `jobs_finished_total{result}`, ditambah metrik default proses Node. `nlp-service` menambah `nlp_model_duration_seconds{model="groq"|"qwen3-4b"|"hsk-lgbm"}`, `nlp_llm_parse_failures_total`, `nlp_ollama_timeouts_total` (nama lama, kini menghitung timeout LLM mana pun), dan `nlp_llm_tokens_per_second`.

Audio klip: saat impor, `api` mengunduh audio YouTube dengan `yt-dlp` (format m4a, tanpa ffmpeg) paralel dengan analisis dan terjemahan, lalu menyimpannya di GridFS (koleksi `audio.*`) agar semua replika melihat berkas yang sama. Kegagalan unduh tidak menggagalkan impor; lagu tetap `ready` tanpa audio, dan menu titik tiga di aplikasi menawarkan "Unduh audio" (job `audio`). `GET /songs/:id/audio` mendukung header Range; tiap baris lirik punya awal dan akhir klip (`time` sampai `end`, maksimal 15 detik). Endpoint audio dipakai langsung oleh pemutar aplikasi, jadi hanya jalan dalam `GUEST_MODE` atau dengan klien yang mengirim header Authorization.

Job aktif yang terputus SIGKILL tidak hilang: lock BullMQ kedaluwarsa dan Pod lain mengambilnya (`maxStalledCount: 3`).

## Masalah umum

| Gejala | Penyebab dan perbaikan |
| --- | --- |
| Impor gagal `NLP_BAD_REQUEST` | Groq menolak permintaan, biasanya model tidak tersedia untuk kunci itu (`groq 404 ... does not exist or you do not have access to it`) atau kunci salah (401). Cek `kubectl -n changxue logs deploy/api` atau log `nlp-service`; ganti `GROQ_MODEL` dengan model dari daftar `/models` |
| `/readyz` `nlp-service` 503 dengan `llm_service: false` | `GROQ_API_KEY` kosong atau ditolak. Kubernetes: `make groq-key`. Lokal: isi `$env:GROQ_API_KEY` lalu mulai ulang `uvicorn` |
| Impor gagal `NLP_UNREACHABLE` atau `NLP_5XX` | `nlp-service` belum jalan atau belum Ready. Cek `curl http://127.0.0.1:8000/readyz` |
| Impor gagal `NLP_5XX` dengan `groq 429 ... Rate limit reached` | Batas 8.000 token per menit Groq terlampaui. `nlp-service` kini menunggu `retry-after`; bila tetap gagal, impor satu lagu sekaligus dan coba lagi setelah sekitar 1 menit |
| Impor gagal `NLP_BAD_REQUEST` dengan `kuota harian Groq habis` | 100 permintaan per hari per model habis. Ganti `GROQ_MODEL` (mis. `openai/gpt-oss-120b`) di `k8s/overlays/demo/kustomization.yaml`, `kubectl apply -k k8s/overlays/demo`, lalu `kubectl -n changxue rollout restart deploy/nlp-service` |
| `LLM_TIMEOUT` atau impor lambat | Jaringan, atau penantian rate limit melebihi `TRANSLATE_TIMEOUT`; job diulang otomatis hingga 3 kali |
| `nlp-service` keluar dengan kode 139 | `hsk_lgbm.txt` berakhiran CRLF; lihat Cara 1 langkah 3 |
| `ModuleNotFoundError: opencc` | Pasang ulang: `pip install -e "nlp-service[train,dev]"` |
| `LYRICS_NOT_FOUND` | LRCLIB tidak punya lirik bersinkron untuk lagu itu; coba lagu lain |
| `MLflow tidak aktif (URI kosong ...)` | `MLFLOW_TRACKING_URI` belum diisi; lihat `model/.env` di atas |
| Port 5000 atau 5001 bentrok | Compose utama dan `mlops/docker-compose.yml` sama-sama memuat MLflow; jalankan satu saja |
| `docker` pipe error atau `500 Internal Server Error` di Windows | Docker Desktop mati atau Engine macet; `wsl --shutdown`, buka lagi Docker Desktop, lalu `docker start changxue-control-plane changxue-worker changxue-worker2` |
| `kubectl`: `TLS handshake timeout`, scheduler `CrashLoopBackOff` | RAM VM WSL2 habis. Hentikan kontainer di luar klaster, hapus sisa `llm-service`, atau naikkan `memory=` di `%USERPROFILE%\.wslconfig` |
| `api` CrashLoop `Authentication failed.` | Kata sandi MongoDB di volume lama berbeda dengan `docker/.env` (`MONGO_INITDB_*` hanya berlaku saat volume pertama dibuat). Samakan dengan `changeUserPassword` atau hapus PVC `data-mongodb-0` |
| `nlp-service` di-`OOMKilled` di Kubernetes | Limit memori di bawah 416Mi; profil puncak sekitar 354 MiB |

## Penyimpangan dari PRD dan proposal

1. **Terjemahan memakai Groq, bukan Qwen3-4B yang dijalankan sendiri** (lihat catatan di awal). Model AI yang tetap berjalan di dalam sistem adalah LightGBM untuk level kata. Data dan hipotesis eksperimen sumber daya tetap berasal dari periode Ollama.
2. **Impor mengambil metadata dan lirik di worker, bukan sebelum `202`.** `yt-dlp` dan LRCLIB bisa makan beberapa detik; PRD mewajibkan `202` < 1 detik. `LYRICS_NOT_FOUND` tetap berakhir sebagai job `failed`.
3. **`POST /songs/import` menerima `force: true`** (dipakai k6) untuk mengimpor lagu yang sama berulang; tanpa itu lagu yang sudah ada dibalas `409`.
4. **Porting FlashKu terbatas pada auth.** Lagu, deck, dan SM-2 ditulis baru di MongoDB. Aplikasi Expo ditulis ulang ramping (tanpa Supabase, i18n, notifikasi).
5. **SM-2 per kata unik per lagu**, rating `again|hard|good|easy`.

## Status verifikasi

Sudah dijalankan:

- Typecheck `api` dan `app`; tes unit 5 di `api/`, 23 di `nlp-service/` (termasuk 6 tes klien Groq dan rate limit), 5 di `model/`.
- Alur impor lagu end-to-end di laptop dengan Ollama; pelatihan dan evaluasi model dengan MLflow.
- Build dan deploy `api`, `nlp-service`, `llm-service` di kind dengan overlay `s1`, `s2`, `s2-nt2`; uji SIGTERM, HPA, dan load test k6 satu run per skenario (semua dengan Ollama, 20 Desember 2026).
- 21 Desember 2026: overlay `demo` dengan Groq di kind (web, api, nlp-service, MongoDB, Redis, Prometheus, Grafana Running); `POST /v1/translate` lewat Groq menjawab 200 dan `/readyz` 200; dashboard Grafana dan target Prometheus terbaca lewat `/grafana/` dan `/prometheus/`.

Belum pernah dijalankan: impor lagu lengkap lewat aplikasi dengan Groq setelah model diganti ke `qwen/qwen3.8-27b`, evaluasi mutu terjemahan Groq (BLEU/chrF), load test dengan Groq, `docker compose up` penuh dengan Groq, workflow `.github/workflows/images.yml`, overlay `s3-1x4` dan `s3-2x2`, `experiments/k6/mixed.js`, pipeline DVC, dan 30 lagu anotasi untuk `eval_song_level.py`. `experiments/k6/songs.json` masih berisi tautan placeholder `REPLACE_*`.
