# Menjalankan aplikasi ChàngXué (jalur tercepat)

Panduan singkat untuk membuka aplikasinya di browser. Panduan lengkap (MLflow, melatih model, Kubernetes, monitoring): [panduan-menjalankan.md](panduan-menjalankan.md).

Terjemahan memakai API Groq, jadi siapkan kunci dari https://console.groq.com/keys. Kunci cukup diisi di terminal, tidak perlu ditulis ke berkas:

```powershell
$env:GROQ_API_KEY = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString 'GROQ API key')).Password
```

Variabel ini hanya berlaku di terminal tempat ia diisi; jalankan `docker compose` (Cara A) atau `uvicorn` (Cara B) dari terminal yang sama.

Jalankan setiap perintah satu per satu, satu blok untuk satu perintah. Menempel beberapa baris sekaligus membuat perintah menyatu dan gagal.

## Pilih satu cara

| Cara | Kelebihan | Syarat |
| --- | --- | --- |
| A. Docker Compose | Satu perintah untuk semua layanan | Docker Desktop menyala, ruang disk sekitar 5 GB, kunci Groq |
| B. Lokal | Lebih ringan, mudah memeriksa tiap bagian | Node.js 22, Python 3.11+, Docker (hanya untuk Mongo dan Redis), yt-dlp, kunci Groq |

## Cara A: Docker Compose

1. Nyalakan **Docker Desktop** dan tunggu sampai statusnya Running. Cek:

```powershell
docker version
```

Bagian `Server` harus muncul. Bila muncul error `dockerDesktopLinuxEngine ... cannot find the file specified`, Docker Desktop belum menyala.

2. Dari root repo, masuk ke folder `docker` (sekali saja):

```powershell
cd docker
```

3. Salin berkas konfigurasi:

```powershell
copy .env.example .env
```

4. Buka `docker/.env` di editor, isi nilainya, lalu simpan. Jangan di-commit dan jangan dibagikan.

| Variabel | Isi |
| --- | --- |
| `MONGO_USER`, `MONGO_PASSWORD` | bebas |
| `JWT_SECRET` | string acak panjang |

5. Pastikan `$env:GROQ_API_KEY` sudah diisi di terminal ini (lihat atas), lalu jalankan:

```powershell
docker compose up --build
```

Pertama kali butuh beberapa menit karena image dibangun. Tunggu sampai log berhenti bergerak.

6. Buka **http://localhost:8080**. API ada di http://localhost:5000 (dokumentasi di `/docs`).

Berhenti: Ctrl+C, lalu:

```powershell
docker compose down
```

## Cara B: Lokal

Buka satu terminal per langkah, mulai dari root repo.

1. MongoDB dan Redis (terminal biasa):

```powershell
docker run -d --name cx-mongo -p 27017:27017 mongo:7
```

```powershell
docker run -d --name cx-redis -p 6379:6379 redis:7-alpine
```

2. Kunci Groq: isi `$env:GROQ_API_KEY` di terminal yang nanti menjalankan `nlp-service` (lihat bagian atas).

3. Pasang dependensi Python dan siapkan data serta model level kata (sekali saja):

```powershell
pip install -e "nlp-service[train,dev]"
```

```powershell
python model/import_hsk.py
```

```powershell
python model/fetch_data.py
```

```powershell
python model/train_hsk.py
```

4. `nlp-service` (terminal sendiri, yang sudah berisi `$env:GROQ_API_KEY`):

```powershell
$env:LLM_PROVIDER = "groq"
```

```powershell
python -m uvicorn nlp_service.main:app --host 127.0.0.1 --port 8000
```

Cek di terminal lain: `curl.exe http://127.0.0.1:8000/readyz` harus 200.

5. `api` (terminal sendiri):

```powershell
cd api
```

```powershell
npm install
```

```powershell
npm run dev
```

Cek: `curl.exe http://localhost:5000/readyz` harus 200.

6. Frontend (terminal sendiri):

```powershell
cd app
```

```powershell
npm install
```

```powershell
$env:EXPO_PUBLIC_API_URL = "http://localhost:5000"
```

```powershell
npx expo start --web
```

7. Buka **http://localhost:8081**.

## Mencoba aplikasi

1. Di layar Lagu, tekan **Tambah lagu**.
2. Tempel tautan YouTube lagu Mandarin yang liriknya ada di LRCLIB, lalu tekan **Impor**.
3. Status job bergerak: Dalam antrean, Mengambil lirik, Menganalisis kata, Menerjemahkan, selesai.
4. Buka lagu yang selesai untuk melihat pinyin, level HSK, dan terjemahan per baris. Kategori lagu: Mudah, Sedang, atau Sulit.

## Bila gagal

| Gejala | Perbaikan |
| --- | --- |
| `docker ... dockerDesktopLinuxEngine ... cannot find the file` | Nyalakan Docker Desktop dulu |
| `cd : Cannot find path ...\docker\docker` | Sudah berada di folder `docker`; jangan `cd docker` dua kali |
| `Copy-Item : A positional parameter cannot be found` | Perintah menyatu karena ditempel bersamaan; jalankan satu per satu |
| Impor gagal `NLP_UNREACHABLE` atau `NLP_5XX` | `nlp-service` belum Ready; cek `/readyz` di port 8000 |
| Impor gagal `NLP_BAD_REQUEST` | Groq menolak: kunci salah atau model tidak tersedia untuk kunci itu. Lihat log `nlp-service`; ganti `GROQ_MODEL` bila perlu |
| Impor gagal `LLM_TIMEOUT` atau `LLM_BAD_OUTPUT` | Rate limit Groq atau jaringan; job diulang otomatis, coba lagi sebentar kemudian |
| `/readyz` `nlp-service` 503 dengan `llm_service: false` | `GROQ_API_KEY` kosong di terminal yang menjalankan `nlp-service` atau Compose |
| Impor gagal `LYRICS_NOT_FOUND` | LRCLIB tidak punya lirik bersinkron untuk lagu itu; coba lagu lain |
| Port 5000 atau 8000 terpakai | Hentikan proses lama, dan jangan jalankan Cara A dan B bersamaan |

Peringatan keamanan: aplikasi berjalan dalam `GUEST_MODE` tanpa login, sehingga siapa pun yang dapat menjangkau API memakai satu pengguna bersama. Jangan buka port 5000 atau 8080 ke jaringan umum.
