# ChàngXué: api, aplikasi, dan resource management

Belajar Mandarin dari lagu YouTube: tempel tautan → lirik LRCLIB → pinyin + level HSK + terjemahan Indonesia → kartu SM-2.

| Folder | Isi |
| --- | --- |
| `api/` | Express 5 + TypeScript, MongoDB, antrean BullMQ (Redis), `/metrics`, probe, graceful shutdown |
| `app/` | Expo (SDK 58) + Expo Router, TanStack Query, Axios. Android dan web |
| `docker/` | Dockerfile `api`, `web`, `nlp-service`, `llm-service`; `docker-compose.yml`; `.env.example` |
| `k8s/` | Kustomize: `base/` per service, `overlays/` (`demo`, `s1`, `s2`, `s2-nt2`, `s3-1x4`, `s3-2x2`), config kind, skrip Secret |
| `Makefile` | `make cluster build load deploy OVERLAY=...` |
| `experiments/` | k6, `collect.sh`, `summarize_k6.py`, `plot.py`, `results/` |
| `docs/analisis-os.md` | Kerangka bab Analisis Sistem Operasi (angka diisi dari `results/`) |

## Jalankan lokal

Docker Compose (mongo, redis, api; `nlp-service` dari Fajar ditambahkan sendiri):

```powershell
cd docker
copy .env.example .env   # isi nilainya
docker compose up --build
```

Aplikasi web:

```powershell
cd app
$env:EXPO_PUBLIC_API_URL = "http://localhost:5000"
npx expo start --web
```

Build web statis (`EXPO_PUBLIC_API_URL` ditanam saat build): `npm run build:web` → `app/dist/`.

Tanpa Docker: jalankan Mongo dan Redis sendiri, lalu `cd api; npm run dev` dan arahkan `NLP_URL` ke `nlp-service` Fajar (default `http://127.0.0.1:8000`).
Sebelum `nlp-service` ada, impor lagu gagal di tahap `analyzing` dengan `NLP_UNREACHABLE`; daftar lagu, deck, dan `/docs` tetap bisa dicoba.
App tidak memakai login: `GUEST_MODE` (default true) memetakan request tanpa token ke satu pengguna bersama `guest`. Endpoint `/auth/*` tetap ada untuk k6 dan klien lain. Set `GUEST_MODE=false` untuk mewajibkan token.

## Kubernetes (kind)

```bash
make cluster                       # kind 3 node + ingress-nginx + metrics-server
make build WEB_API_URL=http://<ip-laptop>/api
make load
make deploy OVERLAY=demo           # atau s1 | s2 | s2-nt2 | s3-1x4 | s3-2x2
```

Secret dibuat dari `docker/.env` oleh `make secrets` (tidak ada nilai rahasia di manifest). Web di `http://<ip>/`, API di `http://<ip>/api`, dokumentasi di `http://<ip>/api/docs`. Urutan demo dosen: [docs/demo.md](docs/demo.md). Ukuran image: [docs/image-sizes.md](docs/image-sizes.md).

**Bagian Fajar** ada di `nlp-service/` (FastAPI) dan `model/` (latih, evaluasi, dokumentasi model). Siapkan data dan model lebih dulu, baru bangun image: `python model/fetch_data.py && python model/train_hsk.py` (lihat [model/README.md](model/README.md)). Model Ollama yang dipakai ada di variabel `LLM_MODEL` (`docker/.env`, ConfigMap `llm-service-config`): isi `qwen3:4b-instruct-2507-q4_K_M`. Tanpa `nlp-service/data/hsk_lgbm.txt`, `/readyz` mengembalikan 503 dan `/v1/analyze` gagal untuk kata di luar daftar HSK.

## Dokumentasi API (Swagger UI)

`http://localhost:5000/docs` menampilkan semua endpoint dan bisa dicoba langsung. Sumbernya satu berkas ditulis tangan, [api/openapi.yaml](api/openapi.yaml); **perbarui bersamaan dengan perubahan endpoint**. Aset Swagger UI ikut paket npm, jadi jalan tanpa internet.

## Kontrak `nlp-service` (versi di path)

- `POST /v1/analyze` `{lines: string[]}` → `{lines: [{tokens: [{hanzi, pinyin, hsk_level, meaning_id}]}], song_level, category, level_distribution}`
- `POST /v1/translate` `{lines: string[]}` → `{translations: (string|null)[], meanings: {hanzi: arti}}`
- Timeout: `/analyze` 10 detik, `/translate` 60 detik. Timeout, jaringan, dan 5xx di-retry 3 kali (backoff eksponensial 2 detik); 4xx langsung `failed`.
- `POST /translate/line` di `api` memakai `/v1/translate` dengan satu baris (belum ada endpoint satu-baris terpisah dari Fajar).

## Perilaku `api` untuk manifest (Aldi)

| Hal | Nilai |
| --- | --- |
| Port | `5000` |
| Liveness | `GET /healthz` |
| Readiness | `GET /readyz` (503 bila Mongo/Redis mati atau saat shutdown) |
| Scrape | `GET /metrics` |
| Env | `MONGO_URI`, `REDIS_URL`, `NLP_URL`, `JWT_SECRET`, `WORKER_CONCURRENCY` (default 2), opsional `SHUTDOWN_TIMEOUT_MS` (25000), `OTP_DEV_ECHO`, `YTDLP_BIN`, `LRCLIB_URL` |
| Sinyal | SIGTERM → `/readyz` 503 → tutup listener → tunggu job aktif ≤ 25 detik → tutup koneksi → exit 0. Set `terminationGracePeriodSeconds: 30` |
| Container | `api/Dockerfile`: user `node`, `tini` sebagai PID 1, `yt-dlp` terpasang. Dockerfile produksi tetap milik Aldi |

Metrik: `http_request_duration_seconds{method,route,status}`, `http_requests_total`, `http_request_errors_total`, `import_queue_length{state}`, `job_stage_duration_seconds{stage}`, `jobs_finished_total{result}`, ditambah metrik default proses Node.

Job aktif yang terputus SIGKILL tidak hilang: lock BullMQ kedaluwarsa dan pod lain mengambilnya (`maxStalledCount: 3`).

## Penyimpangan dari PRD (sengaja)

1. **Impor mengambil metadata dan lirik di worker, bukan sebelum `202`.** `yt-dlp` + LRCLIB bisa makan beberapa detik; PRD mewajibkan `202` < 1 detik. Tahap `fetching` di status job memang ada untuk ini. `LYRICS_NOT_FOUND` tetap berakhir sebagai job `failed`.
2. **`POST /songs/import` menerima `force: true`** (dipakai k6) untuk mengimpor lagu yang sama berulang; tanpa itu lagu yang sudah ada balas `409`.
3. **Porting FlashKu terbatas pada auth.** Repo FlashKu v1 hanya berisi auth; lagu, deck, dan SM-2 ditulis baru di MongoDB. Aplikasi Expo ditulis ulang ramping (tanpa Supabase, i18n, notifikasi) dengan tema yang sama. Fallback web dipasang untuk `expo-secure-store`.
4. **SM-2 per kata unik per lagu**, rating `again|hard|good|easy`.

## Status verifikasi

Sudah jalan: typecheck `api` dan `app`, 4 unit test (`npm test` di `api/`), `expo export --platform web` sukses.

**Belum pernah dijalankan** (tidak ada Docker, Mongo, Redis, k6, yt-dlp, atau kubectl di mesin ini): alur impor end-to-end, `/readyz`, uji SIGTERM, `docker compose`, skrip k6, dan `collect.sh`. Jalankan checklist di bawah sebelum mengandalkannya.

- [ ] `docker compose up` (di `docker/`), daftar → login → impor tautan → job `done`, label + terjemahan tampil di web
- [ ] `docker compose kill -s SIGTERM api` saat impor berjalan: log `shutdown start` → `worker drained` → `shutdown done`, exit 0
- [ ] `curl localhost:5000/readyz` 200; matikan redis → 503
- [ ] `experiments/k6/songs.json` berisi 30 tautan sungguhan yang liriknya ada di LRCLIB (sekarang 3 placeholder `REPLACE_*`)
- [ ] `k6 run experiments/k6/translate.js` dan `import.js` jalan sekali sebelum run resmi

## Eksperimen

```bash
k6 run --out json=experiments/results/S1-1.json -e API_URL=http://<ingress> experiments/k6/mixed.js
experiments/collect.sh S1 1 changxue app=api 1080      # paralel dengan k6
python experiments/summarize_k6.py experiments/results/S1-*.json
python experiments/plot.py
```

Beri nama skenario konsisten (`S1`, `S2-default`, `S2-nt2`, `S3-1x4`, `S3-2x2`), 3 run tiap skenario. Catat spesifikasi host di laporan; jangan pakai VM seri B.

## Belum pernah dijalankan (bagian Docker dan Kubernetes)

Semua berkas di `docker/`, `k8s/`, `Makefile`, dan `.github/workflows/images.yml` hanya divalidasi sebagai YAML/shell yang sah. Tidak ada Docker, kind, kubectl, atau kustomize di mesin tempat berkas ini ditulis, jadi tidak satu pun image pernah dibangun dan tidak ada manifest yang pernah di-apply. Perkirakan perbaikan kecil pada percobaan pertama (jalur patch kustomize, izin volume Mongo/Redis non-root, `pull-model.sh` pada image Ollama).
