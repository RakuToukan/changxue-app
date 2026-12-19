// Impor batch dan terjemahan interaktif berjalan bersamaan: 5, 10, lalu 20 VU, tiap tahap 5 menit, ramp 1 menit.
// VU dibagi dua: setengah impor, setengah terjemahan (dibulatkan ke atas untuk terjemahan).
import { loginTestUser } from './lib.js';
import { importFlow } from './import.js';
import { translateFlow } from './translate.js';
import exec from 'k6/execution';

const STAGES = [5, 10, 20];
const stages = STAGES.flatMap((n) => [{ duration: '1m', target: n }, { duration: '5m', target: n }]);

export const options = {
  scenarios: { mixed: { executor: 'ramping-vus', startVUs: 0, stages, gracefulRampDown: '30s' } },
  thresholds: { http_req_failed: ['rate<0.05'], translate_ms: ['p(95)<5000'], import_accept_ms: ['p(95)<1000'] },
};

export function setup() {
  return { token: loginTestUser('mixed') };
}

export default function (data) {
  if (exec.vu.idInTest % 2 === 0) importFlow(data.token);
  else translateFlow(data.token);
}
