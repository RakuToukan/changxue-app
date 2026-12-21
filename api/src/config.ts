const need = (k: string, fallback?: string): string => {
  const v = process.env[k] ?? fallback;
  if (v === undefined || v === '') throw new Error(`env ${k} wajib diisi`);
  return v;
};

export const config = {
  port: Number(process.env.PORT ?? 5000),
  mongoUri: need('MONGO_URI', process.env.NODE_ENV === 'production' ? undefined : 'mongodb://127.0.0.1:27017/changxue'),
  redisUrl: need('REDIS_URL', process.env.NODE_ENV === 'production' ? undefined : 'redis://127.0.0.1:6379'),
  nlpUrl: need('NLP_URL', process.env.NODE_ENV === 'production' ? undefined : 'http://127.0.0.1:8000').replace(/\/$/, ''),
  jwtSecret: need('JWT_SECRET', process.env.NODE_ENV === 'production' ? undefined : 'dev-secret-ganti-di-produksi'),
  jwtExp: process.env.JWT_EXP ?? '1d',
  workerConcurrency: Math.max(1, Number(process.env.WORKER_CONCURRENCY ?? 2)),
  /** Batas tunggu job aktif saat SIGTERM; harus di bawah terminationGracePeriodSeconds (30). */
  shutdownTimeoutMs: Number(process.env.SHUTDOWN_TIMEOUT_MS ?? 25000),
  analyzeTimeoutMs: Number(process.env.ANALYZE_TIMEOUT_MS ?? 10000),
  translateTimeoutMs: Number(process.env.TRANSLATE_TIMEOUT_MS ?? 60000),
  translateBatch: Number(process.env.TRANSLATE_BATCH ?? 10),
  jobAttempts: 3,
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS ?? 10),
  /** true = OTP ikut dikirim di respons register (dev dan k6); produksi tanpa pengirim email: biarkan false dan baca dari log. */
  otpDevEcho: process.env.OTP_DEV_ECHO === 'true',
  /** true = request tanpa token dipetakan ke satu pengguna bersama "guest" (app tanpa login). */
  guestMode: process.env.GUEST_MODE !== 'false',
  ytDlpBin: process.env.YTDLP_BIN ?? 'yt-dlp',
  /** Unduhan audio YouTube per lagu: batas waktu dan ukuran berkas. */
  audioTimeoutMs: Number(process.env.AUDIO_TIMEOUT_MS ?? 120000),
  audioMaxMb: Number(process.env.AUDIO_MAX_MB ?? 30),
  lrclibUrl: (process.env.LRCLIB_URL ?? 'https://lrclib.net').replace(/\/$/, ''),
};
