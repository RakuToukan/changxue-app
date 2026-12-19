# mlops/ — kerangka untuk Rafif

Kerangka awal, ditulis dari PRD Rakha (bagian "Kontrak dengan anggota lain"). Isi tahap DVC dan skrip evaluasi harus disesuaikan dengan PRD Rafif dan keluaran Fajar; semua yang bertanda `TODO` belum diputuskan.

| Path | Fungsi |
| --- | --- |
| `Makefile` | Satu pintu: `make up`, `make down`, `make repro`, `make mlflow-ui` |
| `docker-compose.yml` | MLflow, Prometheus, Grafana (jalan berdampingan dengan compose di root) |
| `prometheus/prometheus.yml` | Scrape `api:5000/metrics` |
| `prometheus/alerts.yml` | Aturan alert dasar dari metrik `api` |
| `grafana/` | Datasource + dashboard yang dipasang otomatis |
| `dvc.yaml`, `params.yaml` | Pipeline data/model (kerangka) |
| `pipelines/` | Skrip tahap DVC |
| `data/` | Data di bawah DVC (isi tidak di-commit; hanya `.dvc`) |

## Metrik `api` yang dipakai dashboard

`http_request_duration_seconds{method,route,status}` (histogram), `http_requests_total`, `http_request_errors_total`, `import_queue_length{state}`, `job_stage_duration_seconds{stage}` (histogram), `jobs_finished_total{result}`, plus metrik default proses Node. Hasil load test k6 ada di `experiments/results/` untuk ditampilkan terpisah.

## Jalankan

```bash
make up          # mlflow :5001, prometheus :9090, grafana :3000 (admin/admin)
make repro       # dvc repro
```
`docker-compose.yml` ini bergabung ke jaringan compose root (`changxue_default`), jadi Prometheus melihat service `api`. Jalankan `docker compose up` di `docker/` dulu.
