"""Buat semua grafik laporan dari experiments/results/ (pandas + matplotlib).

    python plot.py            → results/fig-*.png
Masukan: <skenario>-<run>-<pod>.cgroup.csv (collect.sh), k6-summary.csv (summarize_k6.py), *.pods.csv.
Skenario dibaca dari nama berkas; gunakan label seperti S1, S2-default, S2-nt2, S3-1x4, S3-2x2.
"""
import pathlib, re
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import pandas as pd

R = pathlib.Path(__file__).parent / 'results'

def load_cgroup() -> pd.DataFrame:
    frames = []
    for f in R.glob('*.cgroup.csv'):
        m = re.match(r'(.+?)-(\d+)-(.+)\.cgroup$', f.stem)
        if not m: continue
        d = pd.read_csv(f)
        if d.empty: continue
        d['scenario'], d['run'], d['pod'] = m.group(1), int(m.group(2)), m.group(3)
        d['t'] = d.ts - d.ts.min()
        d['throttle_ratio'] = d.nr_throttled.diff().clip(lower=0) / d.nr_periods.diff().replace(0, pd.NA)
        d['cpu_cores'] = d.usage_usec.diff().clip(lower=0) / 1e6 / d.ts.diff()
        frames.append(d)
    return pd.concat(frames) if frames else pd.DataFrame()

def fig_throttle_vs_p99(cg, k6):
    """Rasio throttling (rata-rata per run) vs p99 per skenario. Median dan rentang dari 3 run."""
    t = cg.groupby(['scenario', 'run']).throttle_ratio.apply(lambda s: s.astype(float).mean()).reset_index()
    p = k6[k6.metric.str.contains('translate_ms')][['scenario', 'run', 'p99']]
    j = t.merge(p, on=['scenario', 'run'])
    if j.empty: return
    g = j.groupby('scenario').agg(thr=('throttle_ratio', 'median'), p99=('p99', 'median'), p99_min=('p99', 'min'), p99_max=('p99', 'max'))
    fig, ax = plt.subplots(figsize=(6, 4))
    ax.errorbar(g.thr, g.p99, yerr=[g.p99 - g.p99_min, g.p99_max - g.p99], fmt='o', capsize=4)
    for s, r in g.iterrows(): ax.annotate(s, (r.thr, r.p99), textcoords='offset points', xytext=(5, 5))
    ax.set(xlabel='rasio throttling (nr_throttled / nr_periods)', ylabel='p99 translate (ms)', title='CPU throttling vs p99')
    fig.tight_layout(); fig.savefig(R / 'fig-throttle-vs-p99.png', dpi=150)

def fig_memory(cg):
    """Memori per waktu dengan garis memory.max (limit) untuk tiap skenario, run 1."""
    for scen, d in cg[cg.run == 1].groupby('scenario'):
        fig, ax = plt.subplots(figsize=(7, 3.5))
        for pod, p in d.groupby('pod'): ax.plot(p.t, p.memory_current / 2**20, label=pod)
        lim = pd.to_numeric(d.memory_max, errors='coerce').dropna()
        if len(lim) and lim.iloc[0] < 2**60: ax.axhline(lim.iloc[0] / 2**20, color='r', ls='--', label='memory.max')
        oom = d[d.oom_kill.diff().fillna(0) > 0]
        for t in oom.t: ax.axvline(t, color='k', ls=':', label='oom_kill')
        ax.set(xlabel='detik', ylabel='MiB', title=f'Memori — {scen}'); ax.legend(fontsize=7)
        fig.tight_layout(); fig.savefig(R / f'fig-memory-{scen}.png', dpi=150); plt.close(fig)

def fig_p99_bars(k6):
    d = k6[k6.metric == 'translate_ms']
    if d.empty: return
    g = d.groupby('scenario').p99.agg(['median', 'min', 'max'])
    fig, ax = plt.subplots(figsize=(6, 4))
    ax.bar(g.index, g['median'], yerr=[g['median'] - g['min'], g['max'] - g['median']], capsize=4)
    ax.set(ylabel='p99 translate (ms)', title='p99 per skenario (median, rentang 3 run)')
    fig.tight_layout(); fig.savefig(R / 'fig-p99-per-scenario.png', dpi=150)

def table_oom():
    rows = []
    for f in R.glob('*.pods.csv'):
        d = pd.read_csv(f)
        if d.empty: continue
        d = d.groupby('pod').agg(restarts=('restart_count', 'max'), reason=('last_terminated_reason', lambda s: ','.join(sorted(set(s.dropna().astype(str)) - {''}))), qos=('qos_class', 'last')).reset_index()
        d.insert(0, 'run', f.stem.replace('.pods', '')); rows.append(d)
    if rows: pd.concat(rows).to_csv(R / 'table-restarts-oom.csv', index=False)

if __name__ == '__main__':
    cg = load_cgroup()
    k6p = R / 'k6-summary.csv'
    k6 = pd.read_csv(k6p) if k6p.exists() else pd.DataFrame(columns=['scenario', 'run', 'metric', 'p99'])
    if not cg.empty:
        fig_memory(cg)
        if not k6.empty: fig_throttle_vs_p99(cg, k6)
    if not k6.empty: fig_p99_bars(k6)
    table_oom()
    print('grafik di', R)
