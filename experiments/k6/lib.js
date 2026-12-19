import http from 'k6/http';
import { check, fail } from 'k6';

export const BASE = __ENV.API_URL || 'http://localhost:5000';
const json = { headers: { 'Content-Type': 'application/json' } };

/** Daftar + verifikasi + login satu pengguna uji; butuh OTP_DEV_ECHO=true di api. */
export function loginTestUser(tag) {
  const name = `k6_${tag}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const email = `${name}@test.local`;
  const password = 'k6-password-123';
  const reg = http.post(`${BASE}/auth/register`, JSON.stringify({ name, email, password }), json);
  const otp = reg.json('data.otp');
  if (!otp) fail('register tanpa OTP: set OTP_DEV_ECHO=true di api');
  http.post(`${BASE}/auth/verify-otp`, JSON.stringify({ email, otp }), json);
  const login = http.post(`${BASE}/auth/login`, JSON.stringify({ identifier: email, password }), json);
  check(login, { 'login 200': (r) => r.status === 200 });
  return login.json('token');
}

export const authed = (token) => ({ headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } });
