import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { getDB, oid } from '../lib/db';
import { fail, ok } from '../lib/http';
import { requireAuth, uid } from '../lib/auth';
import { parseYoutubeId } from '../lib/lyrics';
import { enqueue } from '../queue';
import { log } from '../lib/log';
import { clipRange, deleteAudioFile, streamAudio } from '../lib/audio';

export const songs = Router();
songs.use(requireAuth);

const CATS = ['mudah', 'sedang', 'sulit'];

const summary = (s: any) => ({
  id: String(s._id),
  youtube_id: s.youtube_id,
  title: s.title,
  artist: s.artist,
  thumbnail_url: s.thumbnail ?? null,
  status: s.status,
  song_level: s.song_level ?? null,
  category: s.category ?? null,
  level_distribution: s.level_distribution ?? null,
  has_audio: s.audio?.status === 'ready',
  audio_status: s.audio?.status ?? null,
  audio_offset: s.audio_offset ?? 0,
  created_at: s.created_at,
});

async function createJob(userId: string, songId: ObjectId, youtubeId: string, kind: 'import' | 'retranslate' | 'audio') {
  const _id = new ObjectId();
  await getDB().collection('jobs').insertOne({
    _id, song_id: songId, user_id: userId, kind, status: 'queued', stage_timings: {}, error_code: null, attempts: 0, created_at: new Date(),
  });
  await enqueue({ jobId: String(_id), songId: String(songId), youtubeId, kind });
  return String(_id);
}

songs.post('/import', async (req, res) => {
  const youtubeId = parseYoutubeId(req.body?.url ?? req.body?.youtube_url);
  if (!youtubeId) return fail(res, 400, 'Tautan YouTube tidak valid');
  const userId = uid(req);
  const col = getDB().collection('songs');

  const existing = await col.findOne({ user_id: userId, youtube_id: youtubeId });
  if (existing && !req.body?.force) {
    if (existing.status === 'ready') return fail(res, 409, 'Lagu sudah ada di perpustakaan', { song_id: String(existing._id) });
    if (existing.status === 'processing') {
      const j = await getDB().collection('jobs').findOne({ song_id: existing._id }, { sort: { created_at: -1 } });
      return ok(res, { job_id: String(j?._id), song_id: String(existing._id) }, 'Sedang diproses', 202);
    }
  }
  // `force` (load test) atau impor ulang lagu gagal: dokumen baru, yang lama dibuang bila gagal.
  if (existing && (existing.status === 'failed')) await col.deleteOne({ _id: existing._id });
  const _id = new ObjectId();
  await col.insertOne({ _id, user_id: userId, youtube_id: youtubeId, title: `YouTube ${youtubeId}`, artist: '', status: 'processing', lines: [], created_at: new Date() });
  const job_id = await createJob(userId, _id, youtubeId, 'import');
  log.info('import accepted', { job_id, route: '/songs/import' });
  return ok(res, { job_id, song_id: String(_id) }, 'Diterima', 202);
});

songs.get('/', async (req, res) => {
  const q: Record<string, unknown> = { user_id: uid(req) };
  if (req.query.level !== undefined) {
    const lv = Number(req.query.level);
    if (!Number.isInteger(lv) || lv < 1 || lv > 6) return fail(res, 400, 'level harus 1-6');
    q.song_level = lv;
  }
  if (req.query.category !== undefined) {
    if (!CATS.includes(String(req.query.category))) return fail(res, 400, 'category harus mudah, sedang, atau sulit');
    q.category = req.query.category;
  }
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const col = getDB().collection('songs');
  const [items, total] = await Promise.all([
    col.find(q, { projection: { lines: 0 } }).sort({ created_at: -1 }).skip(offset).limit(limit).toArray(),
    col.countDocuments(q),
  ]);
  return ok(res, { items: items.map(summary), total });
});

songs.get('/:id', async (req, res) => {
  const id = oid(req.params.id);
  const s = id && (await getDB().collection('songs').findOne({ _id: id, user_id: uid(req) }));
  if (!s) return fail(res, 404, 'Lagu tidak ditemukan');
  return ok(res, {
    ...summary(s),
    translation_failed_lines: s.translation_failed_lines ?? 0,
    lines: (s.lines ?? []).map((l: any, i: number, all: any[]) => ({
      index: l.index,
      time: l.time,
      end: clipRange(all, i).end,
      text: l.text,
      translation_id: l.translation_id,
      translation_failed: l.translation_id == null,
      tokens: l.tokens,
    })),
  });
});

songs.delete('/:id', async (req, res) => {
  const id = oid(req.params.id);
  const userId = uid(req);
  const db = getDB();
  const s = id && (await db.collection('songs').findOne({ _id: id, user_id: userId }, { projection: { status: 1, audio: 1 } }));
  if (!s) return fail(res, 404, 'Lagu tidak ditemukan');
  // Job yang sedang jalan akan menulis ke dokumen yang sudah hilang; tunggu sampai selesai atau gagal.
  if (s.status === 'processing') return fail(res, 409, 'Lagu sedang diproses, coba lagi setelah selesai');
  await Promise.all([
    db.collection('songs').deleteOne({ _id: s._id }),
    db.collection('jobs').deleteMany({ song_id: s._id }),
    db.collection('study_cards').deleteMany({ user_id: userId, song_id: s._id }),
    db.collection('decks').updateMany({ user_id: userId }, { $pull: { song_ids: s._id } as any }),
    deleteAudioFile(s.audio?.file_id),
  ]);
  return ok(res, null, 'Lagu dihapus');
});

songs.post('/:id/retranslate', async (req, res) => {
  const id = oid(req.params.id);
  const s = id && (await getDB().collection('songs').findOne({ _id: id, user_id: uid(req) }));
  if (!s) return fail(res, 404, 'Lagu tidak ditemukan');
  if (s.status !== 'ready') return fail(res, 409, 'Lagu belum selesai diimpor');
  const job_id = await createJob(uid(req), s._id, s.youtube_id, 'retranslate');
  return ok(res, { job_id, song_id: String(s._id) }, 'Diterima', 202);
});

songs.get('/:id/audio', async (req, res) => {
  const id = oid(req.params.id);
  const s = id && (await getDB().collection('songs').findOne({ _id: id, user_id: uid(req) }, { projection: { audio: 1 } }));
  if (!s || s.audio?.status !== 'ready') return fail(res, 404, 'Audio belum tersedia untuk lagu ini');
  return streamAudio(req, res, s.audio);
});

songs.post('/:id/audio', async (req, res) => {
  const id = oid(req.params.id);
  const s = id && (await getDB().collection('songs').findOne({ _id: id, user_id: uid(req) }));
  if (!s) return fail(res, 404, 'Lagu tidak ditemukan');
  if (s.status !== 'ready') return fail(res, 409, 'Lagu belum selesai diimpor');
  const job_id = await createJob(uid(req), s._id, s.youtube_id, 'audio');
  return ok(res, { job_id, song_id: String(s._id) }, 'Diterima', 202);
});

const MAX_OFFSET_S = 15;

/** Geser jendela klip audio satu lagu (detik, negatif = lebih awal). Berlaku untuk semua baris lagu itu. */
songs.patch('/:id', async (req, res) => {
  const id = oid(req.params.id);
  const raw = req.body?.audio_offset;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || Math.abs(raw) > MAX_OFFSET_S) return fail(res, 400, `audio_offset harus angka antara -${MAX_OFFSET_S} dan ${MAX_OFFSET_S}`);
  const audio_offset = Math.round(raw * 10) / 10;
  const r = id && (await getDB().collection('songs').updateOne({ _id: id, user_id: uid(req) }, { $set: { audio_offset } }));
  if (!r || !r.matchedCount) return fail(res, 404, 'Lagu tidak ditemukan');
  return ok(res, { audio_offset });
});
