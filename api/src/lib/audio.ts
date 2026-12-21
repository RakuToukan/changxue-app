import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import type { Request, Response } from 'express';
import { GridFSBucket, ObjectId } from 'mongodb';
import { config } from '../config';
import { getDB } from './db';

const run = promisify(execFile);

export type AudioInfo = { status: 'ready' | 'failed'; file_id?: ObjectId; ext?: string; bytes?: number; error?: string };

/** Panjang klip dibatasi satu baris lirik; baris yang sangat panjang atau terakhir dipotong di sini. */
export const MAX_CLIP_S = 15;
const LAST_LINE_S = 8;

export function clipRange(lines: { time: number }[], i: number): { start: number; end: number } {
  const start = lines[i].time;
  let end = lines[i + 1]?.time ?? start + LAST_LINE_S;
  end = Math.min(end, start + MAX_CLIP_S);
  if (end <= start) end = start + 3;
  return { start: Math.round(start * 100) / 100, end: Math.round(end * 100) / 100 };
}

const bucket = () => new GridFSBucket(getDB(), { bucketName: 'audio' });

const MIME: Record<string, string> = { m4a: 'audio/mp4', mp4: 'audio/mp4', webm: 'audio/webm', opus: 'audio/ogg', ogg: 'audio/ogg', mp3: 'audio/mpeg' };

/** Unduh audio YouTube dengan yt-dlp (tanpa ffmpeg: format m4a langsung) lalu simpan di GridFS agar semua replika api melihat berkas yang sama. */
export async function downloadAudio(youtubeId: string, songId: string): Promise<AudioInfo> {
  // YouTube kadang membalas 403 sesaat; ulangi beberapa kali sebelum menyerah.
  let last: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await downloadOnce(youtubeId, songId);
    } catch (e) {
      last = e;
      if (attempt < 3) await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  throw last;
}

async function downloadOnce(youtubeId: string, songId: string): Promise<AudioInfo> {
  const dir = join(tmpdir(), 'changxue-audio', `${songId}-${Date.now()}`);
  await mkdir(dir, { recursive: true });
  try {
    await run(
      config.ytDlpBin,
      ['-f', 'bestaudio[ext=m4a]/bestaudio', '--no-playlist', '--no-progress', '--no-warnings', '--max-filesize', `${config.audioMaxMb}M`, '-o', join(dir, 'audio.%(ext)s'), `https://www.youtube.com/watch?v=${youtubeId}`],
      { timeout: config.audioTimeoutMs, maxBuffer: 5 * 1024 * 1024 },
    );
    const file = (await readdir(dir)).find((f) => f.startsWith('audio.') && !f.endsWith('.part') && !f.endsWith('.ytdl'));
    if (!file) throw new Error('yt-dlp tidak menghasilkan berkas audio');
    const ext = file.split('.').pop()!.toLowerCase();
    const up = bucket().openUploadStream(`${songId}.${ext}`, { metadata: { song_id: songId, ext } });
    await pipeline(createReadStream(join(dir, file)), up);
    return { status: 'ready', file_id: up.id as ObjectId, ext, bytes: up.length };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function deleteAudioFile(fileId: ObjectId | undefined | null) {
  if (!fileId) return;
  await bucket().delete(fileId).catch(() => undefined);
}

/** Layani audio dengan dukungan Range agar browser bisa melompat ke detik tertentu tanpa mengunduh seluruh berkas. */
export async function streamAudio(req: Request, res: Response, info: AudioInfo) {
  const f = await getDB().collection('audio.files').findOne({ _id: info.file_id });
  if (!f) return res.status(404).json({ status: 'fail', message: 'Audio tidak ditemukan' });
  const size: number = f.length;
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', MIME[info.ext ?? 'm4a'] ?? 'application/octet-stream');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
  let start = 0;
  let end = size - 1;
  if (m && (m[1] || m[2])) {
    if (m[1] === '') { start = Math.max(0, size - Number(m[2])); } else { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); }
    if (start > end || start >= size) { res.status(416).setHeader('Content-Range', `bytes */${size}`); return res.end(); }
    res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  res.setHeader('Content-Length', String(end - start + 1));
  const s = bucket().openDownloadStream(info.file_id!, { start, end: end + 1 });
  s.on('error', () => res.destroy());
  res.on('close', () => s.destroy());
  s.pipe(res);
}
