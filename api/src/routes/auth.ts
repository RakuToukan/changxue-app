import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { config } from '../config';
import { getDB } from '../lib/db';
import { fail, ok } from '../lib/http';
import { signToken } from '../lib/auth';
import { log } from '../lib/log';

export const auth = Router();

const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*$/;
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_TRIES = 5;

async function issueOtp(email: string): Promise<string> {
  const otp = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await getDB().collection('otps').updateOne(
    { email },
    { $set: { hash: await bcrypt.hash(otp, 4), expires_at: new Date(Date.now() + OTP_TTL_MS), tries: 0 } },
    { upsert: true },
  );
  log.info('otp issued', { email, ...(config.otpDevEcho ? { otp } : {}) });
  return otp;
}

auth.post('/register', async (req, res) => {
  const { name, email, password } = req.body ?? {};
  const errors: Record<string, string> = {};
  if (typeof name !== 'string' || !name.trim()) errors.name = 'Nama wajib diisi';
  else if (name.includes('@')) errors.name = 'Nama tidak boleh berisi @';
  if (typeof email !== 'string' || !EMAIL_RE.test(email)) errors.email = 'Email tidak valid';
  if (typeof password !== 'string' || password.length < 6) errors.password = 'Kata sandi minimal 6 karakter';
  if (Object.keys(errors).length) return fail(res, 400, 'Input tidak valid', { errors });

  const users = getDB().collection('users');
  const em = String(email).toLowerCase();
  const taken = await users.findOne({ $or: [{ email: em }, { name }] });
  if (taken) {
    if (taken.email === em && !taken.email_verified) {
      // Belum verifikasi: kirim ulang OTP, jangan bocorkan apa pun selain itu.
      const otp = await issueOtp(em);
      return ok(res, { email: em, ...(config.otpDevEcho && { otp }) }, 'OTP dikirim ulang', 200);
    }
    return fail(res, 409, 'Input tidak valid', { errors: { [taken.email === em ? 'email' : 'name']: 'Sudah dipakai' } });
  }
  await users.insertOne({ name: name.trim(), email: em, password: await bcrypt.hash(password, config.bcryptRounds), email_verified: null, created_at: new Date() });
  const otp = await issueOtp(em);
  return ok(res, { email: em, ...(config.otpDevEcho && { otp }) }, 'Pendaftaran berhasil, verifikasi OTP', 201);
});

auth.post('/verify-otp', async (req, res) => {
  const { email, otp } = req.body ?? {};
  if (typeof email !== 'string' || typeof otp !== 'string') return fail(res, 400, 'email dan otp wajib');
  const em = email.toLowerCase();
  const rec = await getDB().collection('otps').findOne({ email: em });
  if (!rec || rec.expires_at < new Date() || rec.tries >= MAX_OTP_TRIES) return fail(res, 400, 'OTP tidak valid atau kedaluwarsa');
  if (!(await bcrypt.compare(otp, rec.hash))) {
    await getDB().collection('otps').updateOne({ email: em }, { $inc: { tries: 1 } });
    return fail(res, 400, 'OTP tidak valid atau kedaluwarsa');
  }
  const user = await getDB().collection('users').findOneAndUpdate({ email: em }, { $set: { email_verified: new Date() } }, { returnDocument: 'after' });
  await getDB().collection('otps').deleteOne({ email: em });
  if (!user) return fail(res, 404, 'Pengguna tidak ditemukan');
  return ok(res, { id: user._id, name: user.name, email: user.email }, 'Email terverifikasi', 200);
});

auth.post('/login', async (req, res) => {
  const { identifier, password } = req.body ?? {};
  if (typeof identifier !== 'string' || typeof password !== 'string') return fail(res, 400, 'identifier dan password wajib');
  const users = getDB().collection('users');
  const user = identifier.includes('@') ? await users.findOne({ email: identifier.toLowerCase() }) : await users.findOne({ name: identifier });
  if (!user || !(await bcrypt.compare(password, user.password))) return fail(res, 400, 'Nama, email, atau kata sandi salah');
  if (!user.email_verified) return fail(res, 403, 'Email belum diverifikasi', { code: 'EMAIL_NOT_VERIFIED' });
  return res.json({
    status: 'success',
    message: 'Login berhasil',
    data: { id: user._id, name: user.name, email: user.email },
    token: signToken(String(user._id), user.name),
  });
});
