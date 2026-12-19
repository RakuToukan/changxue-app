import axios, { isAxiosError } from 'axios';
import { API_URL } from '@/lib/config';
import { storage } from '@/lib/storage';

export const TOKEN_KEY = 'changxue.token';

export const api = axios.create({ baseURL: API_URL, timeout: 70000, headers: { 'Content-Type': 'application/json' } });

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: (() => void) | null) => { onUnauthorized = fn; };

api.interceptors.request.use(async (config) => {
  const token = await storage.get(TOKEN_KEY);
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (e) => {
    if (isAxiosError(e) && e.response?.status === 401 && !e.config?.url?.startsWith('/auth/')) onUnauthorized?.();
    return Promise.reject(e);
  },
);

export function errorMessage(e: unknown): string {
  if (isAxiosError(e)) {
    if (!e.response) return `Tidak bisa terhubung ke server (${API_URL}).`;
    const b = e.response.data as { message?: string; errors?: Record<string, string> } | undefined;
    if (b?.errors) return Object.values(b.errors).join('\n');
    if (b?.message) return b.message;
    return `Server membalas ${e.response.status}.`;
  }
  return e instanceof Error ? e.message : 'Terjadi kesalahan.';
}

export const errorStatus = (e: unknown) => (isAxiosError(e) ? e.response?.status : undefined);
