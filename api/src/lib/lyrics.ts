import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { config } from '../config';

const run = promisify(execFile);

export type Meta = { title: string; artist: string; duration: number; thumbnail?: string };
export type LrcLine = { time: number; text: string };

export class LyricsNotFound extends Error {
  code = 'LYRICS_NOT_FOUND';
}

const YT_RE = /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;

export function parseYoutubeId(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  return YT_RE.exec(url.trim())?.[1] ?? null;
}

/** Bersihkan judul YouTube: "Artis - Judul (Official MV)" → {artist, title}. */
export function splitTitle(raw: string, channel: string): { title: string; artist: string } {
  const clean = raw.replace(/[\(\[（【][^)\]）】]*(official|mv|lyric|audio|video|官方|歌词|完整版|高清)[^)\]）】]*[\)\]）】]/gi, '').trim();
  const m = clean.split(/\s[-–—|]\s|\s?[-–—]\s?/);
  if (m.length >= 2) return { artist: m[0].trim(), title: m.slice(1).join(' - ').trim() };
  return { artist: channel.replace(/ - Topic$/, '').replace(/VEVO$/i, '').trim(), title: clean };
}

export async function fetchMeta(videoId: string): Promise<Meta> {
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  try {
    const { stdout } = await run(config.ytDlpBin, ['--dump-json', '--no-playlist', '--skip-download', url], { timeout: 30000, maxBuffer: 20 * 1024 * 1024 });
    const j = JSON.parse(stdout);
    const s = splitTitle(j.track ? String(j.track) : String(j.title), String(j.artist ?? j.channel ?? j.uploader ?? ''));
    return { title: j.track ? String(j.track) : s.title, artist: j.artist ? String(j.artist).split(',')[0] : s.artist, duration: Math.round(j.duration ?? 0), thumbnail: j.thumbnail };
  } catch {
    // yt-dlp tidak ada atau gagal: pakai oEmbed.
  }
  // Cadangan tanpa yt-dlp: oEmbed hanya memberi judul + kanal, tanpa durasi.
  const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw Object.assign(new Error(`metadata YouTube gagal (${r.status})`), { code: 'METADATA_FAILED', transient: r.status >= 500 });
  const j: any = await r.json();
  const s = splitTitle(String(j.title), String(j.author_name ?? ''));
  return { ...s, duration: 0, thumbnail: j.thumbnail_url };
}

export function parseLrc(lrc: string): LrcLine[] {
  const out: LrcLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const tags = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    if (!tags.length || !text) continue;
    for (const t of tags) out.push({ time: Number(t[1]) * 60 + Number(t[2]), text });
  }
  return out.sort((a, b) => a.time - b.time);
}

const HAN = /[\u3400-\u9fff]/;

export async function fetchLyrics(meta: Meta): Promise<LrcLine[]> {
  const q = new URLSearchParams({ track_name: meta.title, artist_name: meta.artist });
  if (meta.duration) q.set('duration', String(meta.duration));
  const get = async (path: string) => {
    const r = await fetch(`${config.lrclibUrl}${path}`, { headers: { 'user-agent': 'changxue-api/1.0' }, signal: AbortSignal.timeout(15000) });
    if (r.status === 404) return null;
    if (!r.ok) throw Object.assign(new Error(`LRCLIB ${r.status}`), { code: 'LRCLIB_ERROR', transient: r.status >= 500 });
    return r.json() as Promise<any>;
  };
  let hit = await get(`/api/get?${q}`);
  if (!hit?.syncedLyrics) {
    const list = await get(`/api/search?${new URLSearchParams({ q: `${meta.artist} ${meta.title}`.trim() })}`);
    hit = (Array.isArray(list) ? list : []).find((x: any) => x.syncedLyrics) ?? hit;
  }
  const lines = hit?.syncedLyrics ? parseLrc(hit.syncedLyrics) : [];
  if (!lines.some((l) => HAN.test(l.text))) throw new LyricsNotFound('Lirik bersinkron berhuruf Mandarin tidak ditemukan di LRCLIB');
  return lines;
}
