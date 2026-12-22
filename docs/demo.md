# Demo uji langsung (urutan dosen)

Latih dua kali berturut-turut sebelum presentasi. Prasyarat: `make cluster`, `make build`, `make load SERVICES="api web nlp-service"`, `make deploy OVERLAY=demo`, dan `make groq-key` sudah selesai dan semua pod `Ready`. Overlay `demo` memakai Groq untuk terjemahan dan tidak memasang `llm-service`.

## 1. Status cluster
```bash
kubectl get pods,svc,deploy,hpa -n changxue
```
Semua `Running` dan `Ready`. HPA menampilkan target CPU (bukan `<unknown>`; bila `<unknown>`, metrics-server belum siap atau `requests.cpu` kosong).

## 2. Self-healing
```bash
kubectl get pods -n changxue -w            # terminal A
kubectl delete pod -n changxue -l app.kubernetes.io/name=api   # terminal B
```
Pod baru muncul otomatis dan kembali `Ready`. Lanjut: mulai impor lagu, hapus pod `api` di tengah job, lalu tunjukkan job selesai oleh pod baru (lock BullMQ kedaluwarsa dan job diambil ulang). Log shutdown:
```bash
kubectl logs -n changxue deploy/api | grep -E "shutdown|worker"
```

## 3. HPA bereaksi
```bash
kubectl get hpa -n changxue -w                # terminal A
# terminal B, dari mesin LAIN (bukan laptop cluster):
k6 run -e API_URL=http://<ip-laptop>/api experiments/k6/translate.js
```
Replika `nlp-service` naik saat CPU > 70%. Siapkan versi singkat (`-e DURATION=2m -e VUS=20`).

## 4. Dockerfile
Tunjukkan `docker/api.Dockerfile`: multi-stage, `USER node`, `tini`, tanpa `.env`/secret. Bukti non-root:
```bash
kubectl exec -n changxue deploy/api -- id
kubectl exec -n changxue deploy/api -- cat /proc/1/comm      # tini
```

## 5. Image di GHCR dan ukurannya
Buka halaman package di GitHub, lalu tampilkan `docs/image-sizes.md`.

## 6. Model AI dan monitoring
Model yang berjalan di klaster adalah LightGBM di dalam `nlp-service`; terjemahan memakai Groq.
```bash
kubectl exec -n changxue deploy/nlp-service -- python -c "import urllib.request as u; print(u.urlopen('http://127.0.0.1:8000/readyz').read())"
```
Harus `{"hsk_model":true,"llm_service":true}`. Lalu buka http://localhost/grafana/ (folder ChangXue: dashboard `api` dan `nlp-service dan model`) untuk latensi, jumlah request, dan tingkat error, serta http://localhost/prometheus/ → Status → Targets.

## Bukti cgroup untuk bab OS (Rakha)
```bash
kubectl exec -n changxue deploy/api -- sh -c 'cat /sys/fs/cgroup/cpu.max /sys/fs/cgroup/memory.max'
kubectl get pod -n changxue -l app.kubernetes.io/name=api -o jsonpath='{.items[0].status.qosClass}'
```

## Checklist sebelum latihan
- [ ] `make cgroup-check` mencetak `cgroup2fs`
- [ ] `make lint` lolos (semua overlay ter-build)
- [ ] `docker/.env` ada; `kubectl get nodes` 3 node `Ready`
- [ ] `make groq-key` sudah dijalankan; `make wait` selesai (semua workload Ready; `llm-service` tidak ada di overlay `demo`)
- [ ] Grafana http://localhost/grafana/ dan Prometheus http://localhost/prometheus/ terbuka
- [ ] `kubectl top pods -n changxue` menampilkan angka; `kubectl get hpa -n changxue` target bukan `<unknown>`
- [ ] Mesin kedua untuk k6 sudah terpasang dan bisa menjangkau `http://<ip-laptop>/api`
- [ ] Halaman paket GHCR dan `docs/image-sizes.md` sudah terbuka di tab browser

## Log latihan (syarat selesai: dua kali berturut-turut lancar)
| Latihan | Tanggal | Langkah 1-5 lancar? | Masalah / catatan | Durasi |
| --- | --- | --- | --- | --- |
| 1 | | | | |
| 2 | | | | |
