# Panduan perintah demo

Semua perintah untuk **PowerShell**, dijalankan dari root repo (`changxue-app/`). Jalankan satu blok sekaligus. Perintah yang berjalan terus (`-w`, `-f`) dihentikan dengan Ctrl+C.

Siapkan dua terminal, **A** (memantau) dan **B** (menjalankan perintah), serta tab browser:

| Tab | Alamat |
| --- | --- |
| Aplikasi | http://localhost/ |
| Swagger API | http://localhost/api/docs/ |
| Grafana (admin/admin, folder ChangXue) | http://localhost/grafana/ |
| Prometheus targets | http://localhost/prometheus/targets |

Port 80 hanya terbuka di `127.0.0.1`, jadi demo dilakukan dari laptop klaster, bukan dari HP atau laptop lain.

## 0. Persiapan (30 menit sebelum demo)

Nyalakan Docker Desktop dan tunggu *Engine running*. Bila node belum jalan, nyalakan control-plane **lebih dulu**, karena ia harus mendapat IP `172.18.0.2`:

```powershell
docker start changxue-control-plane
```
```powershell
docker start changxue-worker changxue-worker2
```
```powershell
kubectl config use-context kind-changxue
```
```powershell
make wait
```

Periksa:

- [ ] `kubectl get nodes`: 3 node `Ready`
- [ ] `kubectl get pods -n changxue`: semua `1/1 Running`
- [ ] `kubectl get hpa -n changxue`: target berupa angka (bukan `<unknown>`) dan `REPLICAS` 1
- [ ] Keempat tab browser terbuka
- [ ] Laptop tersambung internet (terjemahan memakai Groq, lirik dari LRCLIB)
- [ ] Satu tautan lagu cadangan yang sudah pasti ada di LRCLIB

Kuota Groq gratis 100 permintaan per hari, sekitar 4 per lagu 40 baris. Jangan habiskan untuk latihan pada hari demo, dan jangan memakai skrip k6 di `experiments/k6/`: semuanya memanggil terjemahan.

## 1. Aplikasi dari input sampai output

Di http://localhost/:

1. **Tambah lagu**, tempel tautan YouTube, **Impor lagu**.
2. Tunjukkan tahapnya: antrean, ambil lirik, analisis kata, terjemahkan, selesai.
3. Buka lagunya: pinyin, warna level HSK, terjemahan.
4. Tab **Deck**, lalu mulai sesi belajar.

Bila impor tertahan batas per menit Groq (bisa sekitar 30 detik), lanjutkan dengan lagu yang sudah berstatus siap.

## 2. Status klaster

```powershell
kubectl get nodes
```
```powershell
kubectl get pods,svc,deploy,hpa -n changxue
```
```powershell
kubectl get configmap,secret,ingress,pvc -n changxue
```

Jelaskan: tiap layanan punya Deployment atau StatefulSet dan Service sendiri. `get secret` hanya menampilkan nama; jangan tampilkan isinya (`-o yaml`).

Probe liveness dan readiness:

```powershell
kubectl describe deploy api nlp-service web -n changxue | Select-String "^Name:|Liveness|Readiness|Startup"
```

## 3. Self-healing dan graceful shutdown

Terminal A, ikuti log **sebelum** pod dihapus (log pod yang terhapus tidak bisa dibuka lagi):

```powershell
kubectl logs -n changxue -f deploy/api
```

Terminal B:

```powershell
kubectl delete pod -n changxue -l app.kubernetes.io/name=api
```
```powershell
kubectl get pods -n changxue -l app.kubernetes.io/name=api
```

Hasil: terminal A menampilkan `shutdown start` (SIGTERM), `worker drained`, `shutdown done`. Terminal B menampilkan pod bernama baru dengan `AGE` beberapa detik dan `1/1`.

## 4. HPA

Terminal A:

```powershell
kubectl get hpa nlp-service -n changxue -w
```

Terminal B (beban 60 detik ke `/v1/analyze`, model LightGBM; tidak memakai kuota Groq):

```powershell
python experiments/hpa_test.py --demo
```

Hasil: CPU melewati 70% dan `REPLICAS` bertambah. Replika baru turun lagi sekitar 5 menit setelah beban berhenti, itu perilaku bawaan HPA.

Tanpa `--demo`, skrip berjalan 180 detik dan **menimpa** `experiments/results/hpa-test.txt`, data yang dikutip di laporan.

## 5. Bukti konsep sistem operasi

**cgroup v2: limit CPU dan memori dari manifest**

```powershell
kubectl exec -n changxue deploy/api -- cat /sys/fs/cgroup/cpu.max /sys/fs/cgroup/memory.max
```

`100000 100000` = 1 CPU; `536870912` = 512 MiB.

**CPU throttling (CFS)**, paling jelas setelah langkah 4:

```powershell
kubectl exec -n changxue deploy/nlp-service -- cat /sys/fs/cgroup/cpu.max /sys/fs/cgroup/cpu.stat
```

`50000 100000` = 0,5 CPU. `nr_throttled` dibanding `nr_periods` adalah porsi periode saat proses ditahan karena kuotanya habis.

**Pemakaian memori dan kejadian OOM**

```powershell
kubectl exec -n changxue deploy/nlp-service -- cat /sys/fs/cgroup/memory.current /sys/fs/cgroup/memory.max /sys/fs/cgroup/memory.events
```

**Proses, PID 1, dan pengguna non-root**

```powershell
kubectl exec -n changxue deploy/api -- id
```
```powershell
kubectl exec -n changxue deploy/api -- cat /proc/1/comm
```

`uid=1000(node)` dan `tini`, yang meneruskan SIGTERM ke Node.

**Kelas QoS dan pemakaian nyata**

```powershell
kubectl get pods -n changxue -o custom-columns=POD:.metadata.name,QOS:.status.qosClass
```
```powershell
kubectl top pods -n changxue
```

## 6. Docker

```powershell
docker images "changxue/*"
```
```powershell
Get-Content docker/api.Dockerfile
```

Tunjukkan dua `FROM` (multi-stage), `USER node`, `ENTRYPOINT` tini, dan tidak ada secret. Ukuran tercatat di [image-sizes.md](image-sizes.md). Bila image sudah dipublikasikan, buka juga halaman paket GHCR.

## 7. Model AI dan MLOps

```powershell
kubectl exec -n changxue deploy/nlp-service -- python -c "import urllib.request as u; print(u.urlopen('http://127.0.0.1:8000/readyz').read())"
```

`hsk_model` adalah LightGBM yang berjalan di dalam klaster; `llm_service` adalah API Groq untuk terjemahan.

- Grafana, folder ChangXue: latensi, jumlah request, tingkat error.
- Prometheus targets: `api` dan `nlp-service` berstatus UP.

## Bila ada masalah saat demo

| Gejala | Tindakan |
| --- | --- |
| `kubectl`: `connection refused` | `docker ps -a`; nyalakan node sesuai langkah 0 |
| `docker start changxue-control-plane` gagal `Address already in use` | IP-nya terpakai worker: `docker stop changxue-worker changxue-worker2`, nyalakan control-plane, lalu kedua worker |
| `TLS handshake timeout` atau sangat lambat | RAM habis; tutup aplikasi lain dan matikan Kubernetes bawaan Docker Desktop (Settings, Kubernetes) |
| `api` `CrashLoopBackOff` dengan `EAI_AGAIN` setelah klaster baru menyala | DNS belum siap; tunggu sekitar 1 menit, pulih sendiri |
| `nlp-service` `0/1`, `llm_service: false` | Kunci ditolak atau internet putus; `make groq-key` |
| Impor gagal `NLP_5XX` | Batas per menit Groq; tunggu 1 menit lalu ulangi |
| Impor gagal `NLP_BAD_REQUEST` | Kuota harian Groq habis atau model ditolak; pakai lagu yang sudah siap |
| Impor gagal `LYRICS_NOT_FOUND` | Lagu tidak ada di LRCLIB; pakai tautan cadangan |

Jangan jalankan saat demo: `docker container prune`, `docker volume prune`, `make cluster-down`, `docker compose down -v`.

## Log latihan (dua kali berturut-turut lancar)

| Latihan | Tanggal | Langkah 1-7 lancar? | Masalah / catatan | Durasi |
| --- | --- | --- | --- | --- |
| 1 | | | | |
| 2 | | | | |
