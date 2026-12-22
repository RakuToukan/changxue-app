# Panduan menjalankan ChàngXué

Panduan langkah demi langkah untuk menjalankan semua bagian: MongoDB, Redis, MLflow, model level kata, kunci Groq, `nlp-service`, `api`, frontend, lalu monitoring dan Kubernetes. Setiap langkah punya pemeriksaan agar kesalahan ketahuan sebelum lanjut. Ringkasan repo ada di [README.md](../README.md).

Terjemahan memakai API Groq sejak 21 Desember 2026; Ollama (`llm-service`) hanya dipakai untuk mengulang eksperimen sumber daya (lihat README).

Semua perintah ditulis untuk PowerShell dan dijalankan dari root repo (`changxue-app/`) kecuali ada `cd`. Buka satu terminal baru untuk setiap proses yang berjalan terus (ditandai **[terminal sendiri]**).

## 0. Pilih jalur

| Jalur | Cocok untuk | Waktu siap |
| --- | --- | --- |
| A. Lokal (bagian 2 sampai 8) | Mengembangkan, mencoba aplikasi, melatih model | 15 sampai 30 menit pertama kali |
| B. Docker Compose (bagian 9) | Menjalankan semua layanan dengan satu perintah | 10 sampai 20 menit (unduh image) |
| C. Kubernetes kind (bagian 11) | Demo dosen dan eksperimen sumber daya | 30 menit atau lebih |

Jalur A dan B memakai port yang sama (5000, 8000, 5001, 27017, 6379), jadi jangan jalankan keduanya bersamaan.

## 1. Prasyarat

| Alat | Versi | Cek |
| --- | --- | --- |
| Node.js | 22 | `node -v` |
| Python | 3.11 atau lebih baru | `python --version` |
| Docker Desktop | cgroup v2 (WSL2) | `docker version` (bagian Server harus muncul) |
| Kunci API Groq | dari https://console.groq.com/keys | lihat bagian 5 |
| Ollama (opsional) | 0.40 atau lebih baru, hanya untuk mengulang eksperimen | `ollama --version` |
| yt-dlp | terbaru, ada di `PATH` | `yt-dlp --version` |
| kind, kubectl, make, k6 | hanya jalur C dan eksperimen | `kind version`, `kubectl version --client`, `make -v`, `k6 version` |

Bila `yt-dlp` belum ada: `pip install yt-dlp`. Bila lokasinya tidak di `PATH`, set `$env:YTDLP_BIN = "C:\jalur\yt-dlp.exe"` sebelum menjalankan `api`.

Docker Desktop harus sudah menyala. Bila muncul error pipe `dockerDesktopLinuxEngine`, buka aplikasi Docker Desktop dan tunggu sampai statusnya Running.

Memori: klaster kind 3 node dengan Prometheus dan Grafana muat di VM WSL2 8 GB bila Ollama tidak ikut dijalankan. Ollama menambah 3 sampai 4 GB; pada 8 GB control plane kind menjadi tidak stabil. Atur batas di `C:\Users\<nama>\.wslconfig` (`memory=`) lalu `wsl --shutdown`.

## 2. MongoDB dan Redis

```powershell
docker run -d --name cx-mongo -p 27017:27017 mongo:7
```

```powershell
docker run -d --name cx-redis -p 6379:6379 redis:7-alpine
```

Pemeriksaan:

```powershell
docker ps --filter "name=cx-"
```

Kedua kontainer harus berstatus `Up`. Bila nama sudah terpakai dari percobaan sebelumnya: `docker start cx-mongo cx-redis`.

## 3. MLflow

**[terminal sendiri]**

```powershell
pip install mlflow
mlflow server --host 127.0.0.1 --port 5001 --backend-store-uri sqlite:///mlflow.db
```

Pemeriksaan: buka http://127.0.0.1:5001, halaman MLflow tampil. Basis data `mlflow.db` dan folder `mlartifacts/` dibuat di folder tempat perintah dijalankan (keduanya tidak masuk git). Jalankan dari root repo agar semua catatan berada di satu tempat.

Beri tahu skrip `model/` di mana MLflow berada (cukup sekali):

```powershell
Set-Content model/.env "MLFLOW_TRACKING_URI=http://127.0.0.1:5001"
```

Tanpa berkas ini skrip tetap jalan, tetapi hanya mencetak peringatan `MLflow tidak aktif` dan tidak mencatat apa pun.

## 4. Data dan model level kata (LightGBM)

```powershell
pip install -e "nlp-service[train,dev]"
python model/import_hsk.py
python model/fetch_data.py
python model/train_hsk.py
python model/eval_hsk.py
```

Fungsi tiap langkah:

| Perintah | Hasil |
| --- | --- |
| `import_hsk.py` | `data/hsk-level-1..6.json` menjadi `nlp-service/data/hsk_words.json` |
| `fetch_data.py` | Mengunduh CC-CEDICT, jumlah goresan, dan FLORES-200 (butuh internet, cukup sekali) |
| `train_hsk.py` | Melatih Logistic Regression dan LightGBM, menyimpan `nlp-service/data/hsk_lgbm.txt` |
| `eval_hsk.py` | Mengevaluasi ulang pada split yang sama |

Pemeriksaan: `train_hsk.py` mencetak akurasi (sekitar 60% untuk 6 kelas) dan muncul run baru `train_hsk` di eksperimen `changxue-nlp` pada http://127.0.0.1:5001. Berkas `nlp-service/data/hsk_lgbm.txt` harus ada.

Uji unit tanpa LLM dan tanpa data asli:

```powershell
pytest nlp-service/tests model/tests
```

## 5. Kunci Groq untuk terjemahan

Buat kunci di https://console.groq.com/keys. Kunci tidak perlu ditulis ke berkas: isi variabel lingkungan di terminal yang akan menjalankan `nlp-service` (ketikan tidak tampil, hilang saat terminal ditutup):

```powershell
$env:GROQ_API_KEY = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString 'GROQ API key')).Password
```

Pemeriksaan (menampilkan model yang boleh dipakai kunci ini; `qwen/qwen3.8-27b` harus ada, kalau tidak pilih model lain dan set `$env:GROQ_MODEL`):

```powershell
(Invoke-RestMethod https://api.groq.com/openai/v1/models -Headers @{Authorization = "Bearer $env:GROQ_API_KEY"}).data.id
```

Galat 401 berarti kunci salah. Jangan menempel kunci ke chat, issue, atau commit.

Mengulang eksperimen dengan Ollama (opsional): `ollama pull qwen3:4b-instruct-2507-q4_K_M`, `ollama serve`, lalu jalankan `nlp-service` dengan `$env:LLM_PROVIDER = "ollama"`. Evaluasi terjemahan Ollama: `python model/eval_translate.py --model qwen3:4b-instruct-2507-q4_K_M --mode line` (skrip ini belum mendukung Groq).

## 6. nlp-service

**[terminal sendiri]**

Di terminal yang sudah berisi `$env:GROQ_API_KEY` (bagian 5):

```powershell
$env:LLM_PROVIDER = "groq"
python -m uvicorn nlp_service.main:app --host 127.0.0.1 --port 8000
```

Variabel opsional (isi sebelum perintah di atas): `$env:GROQ_MODEL` (bawaan `qwen/qwen3.8-27b`), `$env:TRANSLATE_TIMEOUT` (60), `$env:MLFLOW_TRACKING_URI` dan `$env:HSK_MODEL_ALIAS` bila model level kata diambil dari MLflow Model Registry dan bukan dari berkas lokal.

Pemeriksaan:

```powershell
curl.exe http://127.0.0.1:8000/healthz
curl.exe http://127.0.0.1:8000/readyz
```

`/readyz` harus 200 dengan `{"hsk_model":true,"llm_service":true}`. Bila 503: `hsk_model: false` berarti `hsk_lgbm.txt` belum ada atau berakhiran CRLF (ulangi bagian 4); `llm_service: false` berarti kunci Groq kosong atau ditolak (bagian 5).

Setelah mengubah kode atau memasang paket baru, hentikan dengan Ctrl+C lalu jalankan ulang. Bila port 8000 masih dipegang proses lama, tutup proses itu dulu.

## 7. api

**[terminal sendiri]**

```powershell
cd api
npm install
npm run dev
```

Tanpa variabel apa pun, mode dev memakai `mongodb://127.0.0.1:27017/changxue`, `redis://127.0.0.1:6379`, dan `http://127.0.0.1:8000`. Ubah lewat `MONGO_URI`, `REDIS_URL`, `NLP_URL`.

Pemeriksaan:

```powershell
curl.exe http://localhost:5000/healthz
curl.exe http://localhost:5000/readyz
```

`/readyz` harus 200 (503 berarti Mongo atau Redis tidak terjangkau). Dokumentasi interaktif ada di http://localhost:5000/docs. Tes unit (di folder `api/`): `npm test`.

## 8. Frontend

**[terminal sendiri]**

```powershell
cd app
npm install
$env:EXPO_PUBLIC_API_URL = "http://localhost:5000"
npx expo start --web
```

Buka http://localhost:8081.

Cara mencoba: tekan Tambah lagu, tempel tautan YouTube, tekan Impor. Status job tampil bertahap: Dalam antrean, Mengambil lirik, Menganalisis kata, Menerjemahkan, selesai. Lagu yang selesai muncul di daftar dengan kategori Mudah, Sedang, atau Sulit; buka detailnya untuk melihat pinyin, level HSK, dan terjemahan.

Variasi:

| Kebutuhan | Cara |
| --- | --- |
| Emulator Android | `$env:EXPO_PUBLIC_API_URL = "http://10.0.2.2:5000"` lalu `npm run android` |
| Build web statis | `npm run build:web`, hasil di `app/dist/` (alamat API ditanam saat build) |
| Typecheck | `npm run typecheck` |

Peringatan keamanan: `GUEST_MODE` bernilai true secara bawaan, sehingga siapa pun yang dapat menjangkau API memakai satu pengguna bersama tanpa login. Jangan membuka layanan ini ke jaringan umum, dan jangan set `OTP_DEV_ECHO=true` di lingkungan bersama.

### Urutan terminal jalur A

| Terminal | Perintah | Tanda siap |
| --- | --- | --- |
| 1 | `mlflow server ...` | halaman MLflow tampil |
| 2 | `$env:GROQ_API_KEY = ...` lalu `uvicorn ...` | `/readyz` 200 |
| 3 | `npm run dev` di `api/` | `/readyz` 200 |
| 4 | `npx expo start --web` di `app/` | halaman di :8081 |

## 9. Jalur B: Docker Compose

```powershell
cd docker
copy .env.example .env
```

Buka `docker/.env` dan isi nilai berikut (jangan di-commit, jangan dibagikan):

| Variabel | Isi |
| --- | --- |
| `MONGO_USER`, `MONGO_PASSWORD` | bebas, dipakai MongoDB dan `api` |
| `JWT_SECRET` | string acak panjang, mis. hasil `[guid]::NewGuid().ToString("N")` |
| `GROQ_API_KEY` | opsional di berkas; lebih aman diisi di terminal seperti bagian 5 sebelum `docker compose up` |

Jalankan:

```powershell
docker compose up --build
```

Compose menjalankan `nlp-service` dengan `LLM_PROVIDER=groq`; `llm-service` tidak ikut jalan kecuali dengan `--profile ollama` (untuk mengulang eksperimen, bersama `$env:LLM_PROVIDER = "ollama"`). Setelah semua siap:

| Layanan | Alamat |
| --- | --- |
| Web | http://localhost:8080 |
| API | http://localhost:5000 (Swagger di `/docs`) |
| MLflow | http://localhost:5001 |

Pemeriksaan (terminal lain, di `docker/`):

```powershell
docker compose ps
```

Semua layanan harus `healthy`. Berhenti: `docker compose down`. Hapus juga volume (data Mongo, Redis, MLflow): `docker compose down -v`.

Melatih model terhadap MLflow milik Compose: sama seperti bagian 4, dengan `MLFLOW_TRACKING_URI=http://127.0.0.1:5001` di `model/.env`.

## 10. Monitoring: Prometheus dan Grafana

Jalankan setelah Compose bagian 9 menyala (jaringan `changxue_default` harus sudah ada):

```powershell
cd mlops
make up
```

Bila `make` tidak tersedia di PowerShell, jalankan langsung: `docker compose -f docker-compose.yml up -d`.

| Layanan | Alamat | Catatan |
| --- | --- | --- |
| Prometheus | http://localhost:9090 | menu Status → Targets: `api` dan `nlp-service` harus UP |
| Grafana | http://localhost:3000 | login admin/admin; dashboard `api` dan `nlp` sudah terpasang |

`mlops/docker-compose.yml` juga memuat MLflow di port 5001. Bila Compose utama sudah menjalankan `mlflow`, hentikan salah satunya agar port tidak bentrok. Berhenti: `make down`.

## 11. Jalur C: Kubernetes (kind)

Prasyarat: Docker Desktop menyala dengan cgroup v2, `docker/.env` sudah terisi (`MONGO_*`, `JWT_SECRET`; bagian 9), dan `make` tersedia (`winget install ezwinports.make`, atau Git Bash/WSL). Kunci Groq tidak perlu ada di `.env`.

```powershell
make cluster
make build WEB_API_URL=http://localhost/api
make load SERVICES="api web nlp-service"
make deploy OVERLAY=demo
make groq-key
make wait
```

| Langkah | Fungsi |
| --- | --- |
| `make cluster` | Memeriksa cgroup v2, membuat kind 3 node, memasang ingress-nginx dan metrics-server. Lewati bila klaster `changxue` sudah ada (`kind get clusters`) |
| `make build` | Membangun image `api`, `web`, `nlp-service`, `llm-service` (yang terakhir hanya dipakai overlay eksperimen) |
| `make load` | Memasukkan image ke node kind (tanpa registry); `llm-service`, bila disertakan, hanya dimuat ke `changxue-worker` |
| `make deploy` | Membuat Secret dari `docker/.env` (`mongodb-secret`, `api-secret`, `grafana-secret`) lalu `kubectl apply -k k8s/overlays/<OVERLAY>` |
| `make groq-key` | Meminta kunci Groq secara tersembunyi, menyimpannya sebagai Secret `groq-secret`, dan me-restart `nlp-service` ([k8s/set-groq-key.ps1](../k8s/set-groq-key.ps1)) |
| `make wait` | Menunggu semua workload Ready (`llm-service` dilewati bila tidak ada) |

Overlay `demo` memakai Groq, tidak memasang `llm-service`, dan ikut memasang Prometheus serta Grafana (`k8s/monitoring/`). Overlay `s1`, `s2`, `s2-nt2`, `s3-1x4`, `s3-2x2` memakai `llm-service` (Ollama) untuk mengulang eksperimen; jalankan `make load` dengan `llm-service` sebelum memakainya.

Alamat setelah siap:

| Alamat | Isi |
| --- | --- |
| http://localhost/ | aplikasi web |
| http://localhost/api/docs/ | Swagger API |
| http://localhost/grafana/ | Grafana (admin/admin), folder dashboard ChangXue |
| http://localhost/prometheus/ | Prometheus |

Untuk demo dari perangkat lain, bangun dengan `WEB_API_URL=http://<ip-laptop>/api`.

Pemeriksaan:

```powershell
kubectl get pods,svc,deploy,hpa -n changxue
```

Semua Pod `Running` dan `Ready`; HPA `nlp-service` menampilkan target CPU, bukan `<unknown>`. Bila `nlp-service` `0/1`, cek `/readyz`: `llm_service: false` berarti `make groq-key` belum dijalankan atau kuncinya ditolak.

Versi yang sudah diuji: kind v0.33.0 dengan `kindest/node:v1.37.0`, ingress-nginx v1.12.1, metrics-server v0.9.2 (dengan `--kubelet-insecure-tls`). Nilai bawaan di `Makefile` berbeda; timpa dengan `make cluster KIND_NODE_IMAGE=kindest/node:v1.37.0 INGRESS_NGINX_URL=... METRICS_SERVER_URL=...`.

Bila sebelumnya overlay eksperimen pernah diterapkan, hapus sisa `llm-service` agar RAM tidak habis: `kubectl -n changxue delete deploy/llm-service svc/llm-service hpa/llm-service --ignore-not-found`.

Membersihkan: `make undeploy OVERLAY=demo` menghapus workload, `make cluster-down` menghapus klaster.

Urutan demo untuk dosen ada di [demo.md](demo.md), ukuran image di [image-sizes.md](image-sizes.md).

## 12. Eksperimen sumber daya (opsional)

Prasyarat: klaster kind dari bagian 11 sudah Ready dan k6 terpasang. Skenario `s1` sampai `s3` mengukur `llm-service` (Ollama); hasil di `experiments/results/` diambil dengan Ollama pada 20 Desember 2026. Dengan Groq, inferensi terjadi di luar klaster sehingga tidak tercatat pada cgroup.

```bash
experiments/run-scenario-kind.sh      # satu skenario: k6 dan pengumpul cgroup
python experiments/analyze_kind.py    # ringkasan p95/p99, throttling, memori
python experiments/hpa_test.py        # uji HPA
python experiments/sigterm_test.py    # uji graceful shutdown
```

Skrip k6 ada di `experiments/k6/` (`translate-guest.js` untuk mode tamu), hasil di `experiments/results/`. Jalankan k6 dari mesin lain bila ingin pengukuran yang tidak bercampur dengan beban klaster.

## 13. Menghentikan semuanya

| Yang dijalankan | Cara berhenti |
| --- | --- |
| Terminal MLflow, `uvicorn`, `npm run dev`, `expo` | Ctrl+C di terminal masing-masing |
| Ollama (bila dipakai) | Ctrl+C, atau keluar dari aplikasi Ollama di baki sistem |
| MongoDB dan Redis (bagian 2) | `docker stop cx-mongo cx-redis` (hapus: `docker rm cx-mongo cx-redis`) |
| Docker Compose | `docker compose down` di `docker/` |
| Prometheus dan Grafana | `make down` di `mlops/` |
| Klaster kind | `make cluster-down` |

## 14. Masalah umum

| Gejala | Penyebab dan perbaikan |
| --- | --- |
| `docker` pipe error | Docker Desktop belum menyala; jalankan lalu cek `docker version` |
| `make: command not found` di PowerShell | `winget install ezwinports.make`, buka terminal baru; atau pakai Git Bash/WSL |
| `make cgroup-check` gagal `bukan cgroup v2` padahal `docker info` menunjukkan cgroup 2 | Sudah diperbaiki di `Makefile` (path MSYS dan nama busybox); tarik versi terbaru |
| Impor gagal `NLP_BAD_REQUEST` | Groq menolak: model tidak tersedia untuk kunci itu (`404 ... does not exist`) atau kunci salah (401). Ganti `GROQ_MODEL` (bagian 5) |
| Impor gagal `NLP_UNREACHABLE` atau `NLP_5XX` | `nlp-service` belum jalan atau belum Ready. Cek `/readyz` (bagian 6) dan mulai ulang `uvicorn` |
| `ModuleNotFoundError: opencc` | Ulangi `pip install -e "nlp-service[train,dev]"` lalu mulai ulang `uvicorn` |
| `LLM_TIMEOUT` atau `LLM_BAD_OUTPUT` | Rate limit Groq (429), jaringan, atau keluaran model tidak sesuai format; job diulang otomatis. Dengan Ollama: model belum termuat, cek `ollama ps` |
| `LYRICS_NOT_FOUND` | LRCLIB tidak punya lirik bersinkron untuk lagu itu; coba lagu lain |
| `MLflow tidak aktif (URI kosong ...)` | `model/.env` belum dibuat (bagian 3) |
| `/readyz` `nlp-service` 503 | `hsk_model: false`: `hsk_lgbm.txt` belum ada atau CRLF. `llm_service: false`: kunci Groq kosong atau ditolak |
| `nlp-service` keluar dengan kode 139 | `hsk_lgbm.txt` berakhiran CRLF; hapus lalu `git checkout -- nlp-service/data/hsk_lgbm.txt`, bangun ulang image |
| `kubectl`: `TLS handshake timeout`, scheduler `CrashLoopBackOff` | RAM VM WSL2 habis; hentikan kontainer di luar klaster dan sisa `llm-service`, atau naikkan `memory=` di `.wslconfig` |
| Port 5000, 5001, atau 8000 sudah terpakai | Ada proses lama atau jalur A dan B jalan bersamaan; hentikan salah satu |
| Pod `nlp-service` `OOMKilled` | Limit memori di bawah 416Mi; profil puncak sekitar 354 MiB |
| Pod `nlp-service` restart berulang saat CPU dibatasi | Probe terlalu ketat; manifest saat ini memakai `timeoutSeconds: 5` |
| Disk C: penuh saat `kind load` | Berkas sementara ditulis ke `%TEMP%`; arahkan ke drive lain: `$env:TMP = "E:\tmp"; $env:TEMP = "E:\tmp"` |

## 15. Yang belum pernah dijalankan

Impor lagu lengkap lewat aplikasi dengan Groq memakai `qwen/qwen3.8-27b`, evaluasi mutu terjemahan Groq (BLEU/chrF), load test dengan Groq, `docker compose up` penuh dengan Groq, workflow `.github/workflows/images.yml`, overlay `s3-1x4` dan `s3-2x2`, `experiments/k6/mixed.js`, `experiments/collect.sh`, pipeline DVC, dan evaluasi level lagu (`model/eval_song_level.py`, butuh 30 lagu anotasi di `model/data/songs_annotated.jsonl`). Perkirakan perbaikan kecil pada percobaan pertama bagian-bagian itu.
