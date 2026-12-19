# Ukuran image

**Belum diukur.** Jalankan `make build` lalu `make sizes`, tempel hasilnya ke tabel. Target: `api` dan `nlp-service` < 500 MB.

| Image | Tag | Ukuran | Catatan |
| --- | --- | --- | --- |
| changxue/api | | | node:22-slim + yt-dlp + python3 + tini |
| changxue/web | | | nginx-unprivileged + build statis |
| changxue/nlp-service | | | python:3.12-slim + wheel + CC-CEDICT |
| changxue/llm-service | | | ollama/ollama; bobot model di PVC, bukan di image |
