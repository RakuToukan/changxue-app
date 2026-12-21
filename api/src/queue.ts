import { Queue, Worker, UnrecoverableError, type Job } from 'bullmq';
import { ObjectId } from 'mongodb';
import { config } from './config';
import { getDB } from './lib/db';
import { redis } from './lib/redis';
import { log } from './lib/log';
import { jobStageDuration, jobsFinished, setQueueCounts } from './lib/metrics';
import { fetchLyrics, fetchMeta, LyricsNotFound } from './lib/lyrics';
import * as nlp from './lib/nlp';
import { deleteAudioFile, downloadAudio, type AudioInfo } from './lib/audio';

export const QUEUE = 'song-import';

export type ImportPayload = { jobId: string; songId: string; youtubeId: string; kind: 'import' | 'retranslate' | 'audio' };
type Stage = 'fetching' | 'analyzing' | 'translating';

export const queue = new Queue<ImportPayload>(QUEUE, {
  connection: redis,
  defaultJobOptions: {
    attempts: config.jobAttempts,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 3600, count: 1000 },
    removeOnFail: { age: 86400 },
  },
});

export const enqueue = (p: ImportPayload) => queue.add(p.kind, p, { jobId: p.jobId });

let worker: Worker<ImportPayload> | null = null;

const jobs = () => getDB().collection('jobs');
const songs = () => getDB().collection('songs');

async function timed<T>(jobId: string, stage: Stage, fn: () => Promise<T>): Promise<T> {
  await jobs().updateOne({ _id: new ObjectId(jobId) }, { $set: { status: stage } });
  const t0 = performance.now();
  try {
    return await fn();
  } finally {
    const ms = Math.round(performance.now() - t0);
    jobStageDuration.observe({ stage }, ms / 1000);
    await jobs().updateOne({ _id: new ObjectId(jobId) }, { $inc: { [`stage_timings.${stage}`]: ms } });
  }
}

async function translateAll(lines: string[]) {
  const translations: (string | null)[] = [];
  const meanings: Record<string, string> = {};
  for (let i = 0; i < lines.length; i += config.translateBatch) {
    const r = await nlp.translate(lines.slice(i, i + config.translateBatch));
    translations.push(...lines.slice(i, i + config.translateBatch).map((_, k) => r.translations[k] ?? null));
    Object.assign(meanings, r.meanings);
  }
  return { translations, meanings };
}

/** Unduh audio dan catat hasilnya di dokumen lagu. Tidak pernah melempar: kegagalan audio tidak boleh menggagalkan impor. */
async function fetchAudio(jobId: string, songId: string, youtubeId: string): Promise<AudioInfo> {
  const t0 = performance.now();
  let info: AudioInfo;
  try {
    info = await downloadAudio(youtubeId, songId);
  } catch (e: any) {
    info = { status: 'failed', error: String(e?.stderr ?? e?.message ?? e).split('\n').filter(Boolean).pop()?.slice(0, 300) };
    log.warn('audio failed', { job_id: jobId, msg2: info.error });
  }
  const ms = Math.round(performance.now() - t0);
  jobStageDuration.observe({ stage: 'audio' }, ms / 1000);
  await jobs().updateOne({ _id: new ObjectId(jobId) }, { $inc: { 'stage_timings.audio': ms } });
  const sid = new ObjectId(songId);
  // Unduhan ulang yang gagal tidak boleh menimpa audio lama yang masih baik.
  const filter = info.status === 'ready' ? { _id: sid } : { _id: sid, 'audio.status': { $ne: 'ready' } };
  const prev = await songs().findOneAndUpdate(filter, { $set: { audio: info } }, { returnDocument: 'before', projection: { audio: 1 } });
  if (info.status === 'ready') {
    if (!prev) await deleteAudioFile(info.file_id); // lagu dihapus saat unduhan berjalan
    else if (prev.audio?.file_id && String(prev.audio.file_id) !== String(info.file_id)) await deleteAudioFile(prev.audio.file_id);
  }
  return info;
}

async function process_(job: Job<ImportPayload>) {
  const { jobId, songId, kind } = job.data;
  const sid = new ObjectId(songId);
  const jlog = { job_id: jobId };
  await jobs().updateOne({ _id: new ObjectId(jobId) }, { $set: { attempts: job.attemptsMade + 1 } });

  if (kind === 'audio') {
    await jobs().updateOne({ _id: new ObjectId(jobId) }, { $set: { status: 'fetching' } });
    const info = await fetchAudio(jobId, songId, job.data.youtubeId);
    await jobs().updateOne(
      { _id: new ObjectId(jobId) },
      { $set: info.status === 'ready' ? { status: 'done', error_code: null, finished_at: new Date() } : { status: 'failed', error_code: 'AUDIO_FAILED', error_message: info.error ?? 'Unduh audio gagal', finished_at: new Date() } },
    );
    jobsFinished.inc({ result: info.status === 'ready' ? 'done' : 'failed' });
    return;
  }

  let lrc: { time: number; text: string }[];
  let audioP: Promise<AudioInfo> | null = null;
  if (kind === 'import') {
    lrc = await timed(jobId, 'fetching', async () => {
      const meta = await fetchMeta(job.data.youtubeId);
      const lines = await fetchLyrics(meta);
      await songs().updateOne({ _id: sid }, { $set: { title: meta.title, artist: meta.artist, duration: meta.duration, thumbnail: meta.thumbnail ?? null } });
      return lines;
    });

    // Audio diunduh paralel dengan analisis dan terjemahan; hasilnya ditunggu di akhir.
    audioP = fetchAudio(jobId, songId, job.data.youtubeId);
    audioP.catch(() => undefined);

    const analysis = await timed(jobId, 'analyzing', () => nlp.analyze(lrc.map((l) => l.text)));
    await songs().updateOne(
      { _id: sid },
      {
        $set: {
          lines: lrc.map((l, i) => ({ index: i, time: l.time, text: l.text, tokens: analysis.lines[i]?.tokens ?? [], translation_id: null })),
          song_level: analysis.song_level,
          category: analysis.category,
          level_distribution: analysis.level_distribution,
        },
      },
    );
  }

  const song = await songs().findOne({ _id: sid });
  if (!song) throw new UnrecoverableError('SONG_DELETED');
  const texts: string[] = song.lines.map((l: any) => l.text);

  const { translations, meanings } = await timed(jobId, 'translating', () => translateAll(texts));
  const failedLines = translations.filter((t) => !t).length;
  const lines = song.lines.map((l: any, i: number) => ({
    ...l,
    translation_id: translations[i] ?? null,
    tokens: l.tokens.map((t: any) => ({ ...t, meaning_id: meanings[t.hanzi] ?? t.meaning_id ?? null })),
  }));
  await songs().updateOne({ _id: sid }, { $set: { lines, status: 'ready', translation_failed_lines: failedLines } });
  if (audioP) await audioP;
  await jobs().updateOne({ _id: new ObjectId(jobId) }, { $set: { status: 'done', error_code: null, finished_at: new Date() } });
  jobsFinished.inc({ result: 'done' });
  log.info('job done', { ...jlog, ms: await totalMs(jobId) });
}

async function totalMs(jobId: string) {
  const j = await jobs().findOne({ _id: new ObjectId(jobId) });
  return Object.values((j?.stage_timings ?? {}) as Record<string, number>).reduce((a, b) => a + b, 0);
}

function errorCode(e: any): string {
  return e?.code ?? (e instanceof nlp.NlpError ? e.code : e?.message === 'SONG_DELETED' ? 'SONG_DELETED' : 'INTERNAL');
}

function isTransient(e: any): boolean {
  if (e instanceof LyricsNotFound || e instanceof UnrecoverableError) return false;
  if (typeof e?.transient === 'boolean') return e.transient;
  return true;
}

async function handler(job: Job<ImportPayload>) {
  try {
    await process_(job);
  } catch (e: any) {
    const last = job.attemptsMade + 1 >= config.jobAttempts;
    const transient = isTransient(e);
    const code = errorCode(e);
    if (!transient || last) {
      await jobs().updateOne(
        { _id: new ObjectId(job.data.jobId) },
        { $set: { status: 'failed', error_code: code, error_message: String(e?.message ?? e).slice(0, 500), finished_at: new Date() } },
      );
      if (job.data.kind === 'import') await songs().updateOne({ _id: new ObjectId(job.data.songId) }, { $set: { status: 'failed' } });
      jobsFinished.inc({ result: 'failed' });
      log.error('job failed', { job_id: job.data.jobId, error_code: code, msg2: String(e?.message ?? e) });
      throw new UnrecoverableError(`${code}: ${e?.message ?? e}`);
    }
    log.warn('job retry', { job_id: job.data.jobId, attempt: job.attemptsMade + 1, error_code: code });
    throw e;
  }
}

export function startWorker() {
  worker = new Worker<ImportPayload>(QUEUE, handler, {
    connection: redis,
    concurrency: config.workerConcurrency,
    // Job yang pemiliknya mati (SIGKILL) diambil pod lain setelah lock kedaluwarsa.
    maxStalledCount: 3,
  });
  worker.on('error', (e) => log.error('worker error', { msg2: e.message }));
  return worker;
}

/** Berhenti mengambil job baru dan tunggu job aktif sampai `timeoutMs`; mengembalikan jumlah job yang masih aktif. */
export async function stopWorker(timeoutMs: number): Promise<{ clean: boolean }> {
  if (!worker) return { clean: true };
  const w = worker;
  const closed = w.close().then(() => true);
  const timer = new Promise<boolean>((r) => setTimeout(() => r(false), timeoutMs).unref());
  const clean = await Promise.race([closed, timer]);
  // Jangan di-await: close() kedua mengembalikan promise close() pertama, yang baru selesai setelah job aktif selesai
  // (bisa menit) sehingga shutdown menggantung sampai SIGKILL. Job yang ditinggalkan diambil Pod lain saat lock kedaluwarsa.
  if (!clean) void w.close(true).catch(() => undefined);
  return { clean };
}

export function bindQueueGauge() {
  setQueueCounts(() => queue.getJobCounts('waiting', 'active', 'delayed', 'failed'));
}
