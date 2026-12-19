# Bagian laporan: Docker dan Kubernetes (kerangka, diisi hari 18-20)

Isi hanya dari hasil yang benar-benar dijalankan. Tempel keluaran perintah apa adanya; jangan diisi perkiraan.

## 1. Containerisasi (Docker)
- Tabel Dockerfile: stage build, runtime, user non-root, ukuran (dari `make sizes` → `docs/image-sizes.md`).
- Bukti: multi-stage (potongan Dockerfile), `USER` non-root, tidak ada secret di image (`docker history` / `docker run --rm <image> env`), `.dockerignore`.
- Bukti sinyal: PID 1 `tini` di `api`, log `shutdown start → worker drained → shutdown done`.
- `docker compose up`: daftar service, healthcheck, tangkapan `docker compose ps`.
- Registry: tautan paket GHCR, tag = git SHA.

## 2. Orkestrasi (Kubernetes)
- Arsitektur: diagram service, Ingress `/` dan `/api`, StatefulSet MongoDB/Redis, PVC bobot model.
- Tabel objek per service: Deployment/StatefulSet, Service, ConfigMap/Secret, probe, HPA (isi dari `kubectl get`).
- Cluster kind: 1 control-plane + 2 worker, hasil `make cgroup-check`, versi node image.
- Probe dan waktu muat model `llm-service`: _isi hasil ukur nyata_ → nilai `startupProbe` yang dipakai.
- HPA: target CPU, hasil `kubectl get hpa -w` saat beban (tangkapan sebelum/sesudah replika naik).
- Self-healing: tangkapan `kubectl delete pod` dan pod pengganti `Ready`.
- Keamanan pod: `runAsNonRoot`, `allowPrivilegeEscalation: false`, `capabilities.drop: [ALL]`, `readOnlyRootFilesystem`.

## 3. Masalah yang ditemui dan penyelesaiannya
| Masalah | Penyebab | Perbaikan |
| --- | --- | --- |
| _…_ | _…_ | _…_ |

## 4. Keterbatasan
- _isi: mis. RAM host, PVC RWO vs HPA `llm-service`, HPA `nlp-service` bila beban tertahan di LLM_
