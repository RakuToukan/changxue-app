"""Uji HPA nlp-service: beban CPU lewat /v1/analyze (port-forward), lalu catat kubectl get hpa -w. Hasil: results/hpa-test.txt

--demo: beban 60 detik untuk presentasi; hasil ke folder sementara agar data eksperimen di results/ tidak tertimpa."""
import concurrent.futures, datetime, httpx, pathlib, subprocess, sys, tempfile, time

DEMO = "--demo" in sys.argv
SECONDS = 60 if DEMO else 180
OUT = pathlib.Path(tempfile.mkdtemp()) if DEMO else pathlib.Path(__file__).parent / "results"
LINES = ["月亮代表我的心", "你问我爱你有多深", "世界上没有永远", "回忆里孤单的夜晚", "我想看你的微笑", "銀河系的盡頭是什麼", "攀登高峰需要勇氣"] * 30
pf = subprocess.Popen(["kubectl", "-n", "changxue", "port-forward", "svc/nlp-service", "18000:8000"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
hpa = subprocess.Popen(["kubectl", "-n", "changxue", "get", "hpa", "nlp-service", "-w", "--no-headers"], stdout=open(OUT / "hpa-test.hpa.log", "w", encoding="utf-8"), stderr=subprocess.STDOUT)
time.sleep(4)
stop = time.time() + SECONDS
def worker(_):
    n = 0
    c = httpx.Client(base_url="http://127.0.0.1:18000", timeout=60)
    while time.time() < stop:
        try: c.post("/v1/analyze", json={"lines": LINES}); n += 1
        except Exception: time.sleep(0.5)
    return n
t0 = time.time()
with concurrent.futures.ThreadPoolExecutor(8) as ex: done = sum(ex.map(worker, range(8)))
time.sleep(20)
pods = subprocess.run(["kubectl", "-n", "changxue", "get", "pods", "-l", "app.kubernetes.io/name=nlp-service", "--no-headers"], capture_output=True, text=True).stdout
hpa.terminate(); pf.terminate()
(OUT / "hpa-test.txt").write_text(f"mulai {datetime.datetime.fromtimestamp(t0).isoformat(timespec='seconds')}; 8 thread, {SECONDS} detik, {done} permintaan analyze ({len(LINES)} baris tiap permintaan)\n\n--- kubectl get hpa -w ---\n" + (OUT / "hpa-test.hpa.log").read_text(encoding="utf-8") + "\n--- pod nlp-service sesudah beban ---\n" + pods, encoding="utf-8")
print("selesai", done)
