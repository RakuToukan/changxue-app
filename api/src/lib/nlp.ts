import { config } from '../config';

export type Token = { hanzi: string; pinyin: string; hsk_level: number | null; meaning_id?: string | null };
export type AnalyzeResult = {
  lines: { tokens: Token[] }[];
  song_level: number;
  category: 'mudah' | 'sedang' | 'sulit';
  level_distribution: Record<string, number>;
};
export type TranslateResult = { translations: (string | null)[]; meanings: Record<string, string> };

/** Error dari nlp-service. `transient` = layak di-retry (timeout, jaringan, 5xx). */
export class NlpError extends Error {
  constructor(message: string, public transient: boolean, public code = 'NLP_ERROR') {
    super(message);
  }
}

async function post<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${config.nlpUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e: any) {
    const timeout = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    throw new NlpError(timeout ? `nlp ${path} timeout ${timeoutMs}ms` : `nlp ${path} tidak terjangkau: ${e?.cause?.code ?? e?.message}`, true, timeout ? 'NLP_TIMEOUT' : 'NLP_UNREACHABLE');
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new NlpError(`nlp ${path} ${res.status} ${txt.slice(0, 200)}`, res.status >= 500, res.status >= 500 ? 'NLP_5XX' : 'NLP_BAD_REQUEST');
  }
  return (await res.json()) as T;
}

export const analyze = (lines: string[]) => post<AnalyzeResult>('/v1/analyze', { lines }, config.analyzeTimeoutMs);
export const translate = (lines: string[]) => post<TranslateResult>('/v1/translate', { lines }, config.translateTimeoutMs);
/** Satu baris tanpa arti kata: keluaran LLM jauh lebih pendek, dipakai terjemahan interaktif dan load test. */
export const translateLine = (line: string) => post<{ translation: string }>('/v1/translate/line', { line }, config.translateTimeoutMs);
