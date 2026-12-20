"""Ringkas hasil run-scenario-kind.sh: latensi k6 + throttling/memori cgroup pada jendela waktu k6.
Pakai: python analyze_kind.py S1 S2 S2-nt2   →  results/summary-kind.json dan tabel di stdout."""
import csv, datetime, glob, json, math, pathlib, re, sys

R = pathlib.Path(__file__).parent / "results"

def pct(v, p):
    s = sorted(v); k = (len(s) - 1) * p / 100; f, c = math.floor(k), math.ceil(k)
    return s[f] + (s[c] - s[f]) * (k - f)

def k6(name):
    lat, fails, n, t0, t1 = [], 0, 0, None, None
    for line in open(R / f"{name}-1.json", encoding="utf-8"):
        d = json.loads(line)
        if d.get("type") != "Point": continue
        ts = datetime.datetime.fromisoformat(d["data"]["time"]).timestamp()
        t0 = ts if t0 is None else min(t0, ts); t1 = ts if t1 is None else max(t1, ts)
        if d["metric"] == "translate_ms": lat.append(d["data"]["value"])
        elif d["metric"] == "http_req_failed": n += 1; fails += d["data"]["value"]
    return dict(n=len(lat), p50=pct(lat, 50) / 1000, p95=pct(lat, 95) / 1000, p99=pct(lat, 99) / 1000, mean=sum(lat) / len(lat) / 1000,
                max=max(lat) / 1000, fail_pct=100 * fails / n if n else 0, rps=len(lat) / (t1 - t0), t0=t0, t1=t1)

def cg(prefix, name, t0, t1):
    rows_by_file = {}
    for f in glob.glob(str(R / f"{name}-{prefix}-1-*.cgroup.csv")) + glob.glob(str(R / f"{name}-{prefix}-1.cgroup.csv")):
        rows = []
        for r in csv.DictReader(open(f, encoding="utf-8")):
            try:
                ts = int(r["ts"]); vals = {k: int(r[k]) for k in ("usage_usec", "nr_periods", "nr_throttled", "throttled_usec", "memory_current", "oom_kill")}
                vals["memory_peak"] = int(r["memory_peak"] or 0); vals["memory_max"] = int(r["memory_max"]) if r["memory_max"] != "max" else 0
                vals["cpu_quota"] = r["cpu_quota"]
            except (ValueError, TypeError, KeyError): continue
            if t0 - 5 <= ts <= t1 + 10: rows.append({**vals, "ts": ts})
        if len(rows) >= 2: rows_by_file[f] = rows
    out = dict(periods=0, throttled=0, throttled_ms=0.0, cpu_ms=0.0, peak_mib=0.0, max_mib=0.0, oom_kill=0, pods=len(rows_by_file), mem_avg_mib=0.0)
    for rows in rows_by_file.values():
        a, b = rows[0], rows[-1]
        out["periods"] += b["nr_periods"] - a["nr_periods"]; out["throttled"] += b["nr_throttled"] - a["nr_throttled"]
        out["throttled_ms"] += (b["throttled_usec"] - a["throttled_usec"]) / 1000; out["cpu_ms"] += (b["usage_usec"] - a["usage_usec"]) / 1000
        out["peak_mib"] = max(out["peak_mib"], max(r["memory_peak"] for r in rows) / 2**20, max(r["memory_current"] for r in rows) / 2**20)
        out["max_mib"] = max(out["max_mib"], b["memory_max"] / 2**20); out["oom_kill"] += b["oom_kill"] - a["oom_kill"]
        out["mem_avg_mib"] = max(out["mem_avg_mib"], sum(r["memory_current"] for r in rows) / len(rows) / 2**20)
    out["throttle_ratio"] = out["throttled"] / out["periods"] if out["periods"] else 0
    return out

res = {}
for name in sys.argv[1:]:
    r = k6(name)
    r["llm"] = cg("llm", name, r["t0"], r["t1"]); r["nlp"] = cg("nlp", name, r["t0"], r["t1"]); r["api"] = cg("api", name, r["t0"], r["t1"])
    cold = (R / f"{name}-1.coldstart.txt")
    r["coldstart_s"] = int(re.search(r"(\d+) detik", cold.read_text(encoding="utf-8")).group(1)) if cold.exists() else None
    res[name] = r
    print(f"{name}: n={r['n']} p50={r['p50']:.1f}s p95={r['p95']:.1f}s p99={r['p99']:.1f}s rata2={r['mean']:.1f}s rps={r['rps']:.2f} gagal={r['fail_pct']:.1f}% cold={r['coldstart_s']}s")
    for k in ("llm", "nlp", "api"):
        c = r[k]; print(f"   {k}: pod={c['pods']} throttled {c['throttled']}/{c['periods']} ({c['throttle_ratio']*100:.1f}%) throttled_ms={c['throttled_ms']:.0f} cpu_ms={c['cpu_ms']:.0f} mem_peak={c['peak_mib']:.0f}MiB/{c['max_mib']:.0f}MiB oom={c['oom_kill']}")
(R / "summary-kind.json").write_text(json.dumps(res, indent=2), encoding="utf-8")
