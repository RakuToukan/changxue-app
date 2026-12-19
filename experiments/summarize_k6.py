"""Ringkas hasil `k6 run --out json=results/<skenario>-<run>.json` menjadi baris CSV.

Pemakaian: python summarize_k6.py results/S1-1.json [...]  →  results/k6-summary.csv
Metrik: http_req_duration per endpoint (name/url), translate_ms, job_e2e_ms, import_accept_ms, http_req_failed.
"""
import csv, json, math, pathlib, re, sys
from collections import defaultdict

def pct(v, p):
    if not v: return ''
    s = sorted(v); k = (len(s) - 1) * p / 100
    f, c = math.floor(k), math.ceil(k)
    return round(s[f] + (s[c] - s[f]) * (k - f), 1)

def main(paths):
    rows = []
    for path in paths:
        m = re.match(r'(.+)-(\d+)$', pathlib.Path(path).stem)
        scen, run = (m.group(1), int(m.group(2))) if m else (pathlib.Path(path).stem, 0)
        vals, failed = defaultdict(list), [0, 0]
        for line in open(path, encoding='utf8'):
            d = json.loads(line)
            if d.get('type') != 'Point': continue
            name, v = d['metric'], d['data']['value']
            if name in ('translate_ms', 'job_e2e_ms', 'import_accept_ms'): vals[name].append(v)
            elif name == 'http_req_failed': failed[0] += v; failed[1] += 1
            elif name == 'http_req_duration':
                vals['http:' + d['data'].get('tags', {}).get('name', '?')].append(v)
        for metric, v in vals.items():
            rows.append(dict(scenario=scen, run=run, metric=metric, n=len(v), p50=pct(v, 50), p95=pct(v, 95), p99=pct(v, 99),
                             max=round(max(v), 1), fail_rate=round(failed[0] / failed[1], 4) if failed[1] else ''))
    out = pathlib.Path(paths[0]).parent / 'k6-summary.csv'
    with open(out, 'w', newline='', encoding='utf8') as f:
        w = csv.DictWriter(f, fieldnames=['scenario', 'run', 'metric', 'n', 'p50', 'p95', 'p99', 'max', 'fail_rate'])
        w.writeheader(); w.writerows(rows)
    print('ditulis', out)

if __name__ == '__main__':
    if len(sys.argv) < 2: sys.exit(__doc__)
    main(sys.argv[1:])
