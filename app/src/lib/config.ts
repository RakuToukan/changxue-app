/** Dibaca saat build (`expo export`), jadi build web di cluster menunjuk ke Ingress lewat env ini. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:5000').replace(/\/$/, '');
export const POLL_MS = 2000;
