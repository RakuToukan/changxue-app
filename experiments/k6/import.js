// Beban batch: POST /songs/import dari daftar lagu uji, lalu polling /jobs/:id sampai selesai.
// Metrik utama: job_e2e_ms (waktu job end-to-end), import_accept_ms (harus < 1000).
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Counter } from 'k6/metrics';
import { SharedArray } from 'k6/data';
import { BASE, authed, loginTestUser } from './lib.js';

const songs = new SharedArray('songs', () => JSON.parse(open('./songs.json')));
const e2e = new Trend('job_e2e_ms', true);
const accept = new Trend('import_accept_ms', true);
const done = new Counter('jobs_done');
const failed = new Counter('jobs_failed');

export const options = {
  scenarios: {
    import: {
      executor: 'constant-vus',
      vus: Number(__ENV.VUS || 10),
      duration: __ENV.DURATION || '10m',
    },
  },
  // Dicatat, bukan syarat lulus (PRD): abortOnFail tidak dipakai.
  thresholds: { http_req_failed: ['rate<0.05'], import_accept_ms: ['p(95)<1000'] },
};

export function setup() {
  return { token: loginTestUser('import') };
}

export function importFlow(token) {
  const url = songs[Math.floor(Math.random() * songs.length)];
  const t0 = Date.now();
  const r = http.post(`${BASE}/songs/import`, JSON.stringify({ url, force: true }), authed(token));
  accept.add(r.timings.duration);
  if (!check(r, { 'import 202': (x) => x.status === 202 })) return;
  const jobId = r.json('data.job_id');
  for (let i = 0; i < 300; i++) {
    sleep(2);
    const s = http.get(`${BASE}/jobs/${jobId}`, authed(token));
    const st = s.json('data.status');
    if (st === 'done') { e2e.add(Date.now() - t0); done.add(1); return; }
    if (st === 'failed') { failed.add(1); return; }
  }
  failed.add(1);
}

export default function (data) {
  importFlow(data.token);
}
