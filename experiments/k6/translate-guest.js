// Versi ringkas translate.js untuk GUEST_MODE=true: tanpa login/OTP (tidak perlu OTP_DEV_ECHO).
// Pakai: k6 run -e API_URL=http://localhost/api -e VUS=5 -e DURATION=3m --out json=results/S1-1.json translate-guest.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend } from 'k6/metrics';
import { SharedArray } from 'k6/data';

const BASE = __ENV.API_URL || 'http://localhost:5000';
const lines = new SharedArray('lines', () => JSON.parse(open('./lines.json')));
const lat = new Trend('translate_ms', true);

export const options = {
  scenarios: { translate: { executor: 'constant-vus', vus: Number(__ENV.VUS || 5), duration: __ENV.DURATION || '3m', gracefulStop: '90s' } },
  thresholds: { http_req_failed: ['rate<0.05'], translate_ms: ['p(95)<5000'] },
};

export default function () {
  const line = lines[Math.floor(Math.random() * lines.length)];
  const r = http.post(`${BASE}/translate/line`, JSON.stringify({ line }), { headers: { 'Content-Type': 'application/json' }, timeout: '120s' });
  lat.add(r.timings.duration);
  check(r, { 'translate 200': (x) => x.status === 200 });
  sleep(1);
}
