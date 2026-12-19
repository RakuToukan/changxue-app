import axios, { isAxiosError } from 'axios';
import { API_URL } from '@/lib/config';

export const api = axios.create({ baseURL: API_URL, timeout: 70000, headers: { 'Content-Type': 'application/json' } });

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
