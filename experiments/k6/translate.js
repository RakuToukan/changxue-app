// Latency interaktif: POST /translate/line dengan baris acak. Threshold dicatat: p95 < 5 detik.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend } from 'k6/metrics';
import { SharedArray } from 'k6/data';
import { BASE, authed, loginTestUser } from './lib.js';

const lines = new SharedArray('lines', () => JSON.parse(open('./lines.json')));
const lat = new Trend('translate_ms', true);

export const options = {
  scenarios: {
    translate: { executor: 'constant-vus', vus: Number(__ENV.VUS || 10), duration: __ENV.DURATION || '10m' },
  },
  thresholds: { http_req_failed: ['rate<0.05'], translate_ms: ['p(95)<5000'] },
};

export function setup() {
  return { token: loginTestUser('translate') };
}

export function translateFlow(token) {
  const line = lines[Math.floor(Math.random() * lines.length)];
  const r = http.post(`${BASE}/translate/line`, JSON.stringify({ line }), authed(token));
  lat.add(r.timings.duration);
  check(r, { 'translate 200': (x) => x.status === 200 });
  sleep(1);
}

export default function (data) {
  translateFlow(data.token);
}
