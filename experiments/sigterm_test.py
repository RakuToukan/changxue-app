"""Uji graceful shutdown api: hapus Pod api saat job impor berada di tahap translating.
Mencatat log shutdown Pod lama (kubectl logs -f), garis waktu job, dan Pod pengganti. Hasil: results/sigterm-test.txt"""
import datetime, httpx, pathlib, subprocess, sys, time

OUT = pathlib.Path(__file__).parent / "results"
BASE = "http://127.0.0.1/api"
NS = "changxue"
def sh(*a): return subprocess.run(a, capture_output=True, text=True, encoding="utf-8").stdout.strip()
def now(): return datetime.datetime.now().strftime("%H:%M:%S")
log = []
def say(m): line = f"{now()} {m}"; print(line, flush=True); log.append(line)

old = sh("kubectl", "-n", NS, "get", "pod", "-l", "app.kubernetes.io/name=api", "-o", "jsonpath={.items[0].metadata.name}")
say(f"Pod api awal: {old}")
follow = subprocess.Popen(["kubectl", "-n", NS, "logs", "-f", old], stdout=open(OUT / "sigterm-api-old.log", "w", encoding="utf-8"), stderr=subprocess.STDOUT)
c = httpx.Client(base_url=BASE, timeout=30)
r = c.post("/songs/import", json={"url": "https://youtu.be/0Kh96n67wgk", "force": True}); d = r.json()["data"]; job = d["job_id"]
say(f"import diterima: job={job}")
stage = None
for _ in range(240):
    j = c.get(f"/jobs/{job}").json()["data"]; s = (j["status"], j.get("attempts"))
    if s != stage: say(f"job status={j['status']} attempts={j.get('attempts')}"); stage = s
    if j["status"] == "translating": break
    time.sleep(1)
time.sleep(8)
say("MENGHAPUS Pod api (kubectl delete pod) saat tahap translating berjalan")
t0 = time.time(); subprocess.run(["kubectl", "-n", NS, "delete", "pod", old, "--wait=false"], capture_output=True)
while time.time() - t0 < 120:
    p = sh("kubectl", "-n", NS, "get", "pod", old, "--ignore-not-found", "-o", "name")
    if not p: break
    time.sleep(1)
say(f"Pod lama hilang setelah {time.time()-t0:.1f} detik sejak perintah delete")
new = ""
for _ in range(120):
    new = sh("kubectl", "-n", NS, "get", "pod", "-l", "app.kubernetes.io/name=api", "-o", "jsonpath={.items[*].metadata.name}").replace(old, "").strip()
    if new:
        ready = sh("kubectl", "-n", NS, "get", "pod", new, "-o", "jsonpath={.status.containerStatuses[0].ready}")
        if ready == "true": break
    time.sleep(2)
say(f"Pod pengganti Ready: {new} (+{time.time()-t0:.1f} detik)")
stage = None
for _ in range(600):
    try: j = c.get(f"/jobs/{job}").json()["data"]
    except Exception: time.sleep(2); continue
    s = (j["status"], j.get("attempts"))
    if s != stage: say(f"job status={j['status']} attempts={j.get('attempts')} error={j.get('error_code')}"); stage = s
    if j["status"] in ("done", "failed"): break
    time.sleep(3)
say(f"job akhir: {j}")
follow.terminate()
(OUT / "sigterm-test.txt").write_text("\n".join(log) + "\n\n--- log Pod api lama (kubectl logs -f) ---\n" + (OUT / "sigterm-api-old.log").read_text(encoding="utf-8"), encoding="utf-8")
print("selesai")
