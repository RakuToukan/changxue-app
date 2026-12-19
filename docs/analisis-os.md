# Bab Analisis Sistem Operasi (kerangka, belum berisi hasil)

Setiap konsep memakai pola: penjelasan (1 paragraf) → harapan → data (grafik/tabel) → penjelasan hasil. **Kolom "Hasil" sengaja kosong sampai eksperimen hari 14-17 selesai; jangan diisi dengan perkiraan.** Hipotesis yang tidak terbukti tetap dilaporkan.

Host eksperimen: _isi: CPU, RAM, OS, versi kernel, kind/Docker Desktop/WSL2 atau VM Azure D4s_v5_

## 1. Penjadwalan CPU (CFS) dan throttling
- Hipotesis H1: limit CPU turun → p95/p99 naik. H2: `num_thread` > limit → throttling dan p99 melonjak.
- Data: `cpu.max`, `nr_throttled / nr_periods`, `throttled_usec` (`results/*.cgroup.csv`), p95/p99 k6 (`results/k6-summary.csv`).
- Grafik: `fig-throttle-vs-p99.png`, `fig-p99-per-scenario.png`.
- Hasil: _…_  Penjelasan: _…_

## 2. Manajemen memori dan OOM killer
- Hipotesis H3: memory limit < bobot model + KV cache → `OOMKilled`.
- Data: `memory.peak`, `memory.events` (`oom_kill`), `restartCount`, `reason: OOMKilled` (`results/*.pods.csv`, `table-restarts-oom.csv`), cold vs warm start.
- Grafik: `fig-memory-<skenario>.png`.
- Hasil: _…_  Penjelasan: _…_

## 3. cgroups v2 dan namespaces
- Terjemahan manifest → file cgroup: `cpu.weight`, `cpu.max`, `memory.max`; QoS Guaranteed vs Burstable; PID 1 di pod vs di node (`results/*.cgroup-static.txt`).

| Manifest (requests/limits) | `cpu.weight` | `cpu.max` | `memory.max` | `qosClass` |
| --- | --- | --- | --- | --- |
| _…_ | _…_ | _…_ | _…_ | _…_ |

## 4. Proses dan sinyal (tambahan)
- `kubectl delete pod` pada `api`: log JSON `shutdown start` → `worker drained` → `shutdown done` (timestamp dari `docker logs`/`kubectl logs`). Bandingkan job aktif yang selesai vs terputus. Tunjukkan PID 1 (`tini` atau `node`).
- Timeline: SIGTERM → `/readyz` 503 → exit.

## Tabel asal-usul requests/limits final
Dasar awal: request = p95 pemakaian, limit = puncak + 20% (profiling 10 VU, 10 menit, tanpa limit).

| Layanan | CPU req | CPU limit | Mem req | Mem limit | Asal nilai (berkas data) |
| --- | --- | --- | --- | --- | --- |
| api | _…_ | _…_ | _…_ | _…_ | _…_ |
| nlp-service | _…_ | _…_ | _…_ | _…_ | _…_ |
| llm-service | _…_ | _…_ | _…_ | _…_ | _…_ |
