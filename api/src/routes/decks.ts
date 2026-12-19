import { Router } from 'express';
import { getDB, oid } from '../lib/db';
import { fail, ok } from '../lib/http';
import { requireAuth, uid } from '../lib/auth';

export const decks = Router();
decks.use(requireAuth);

const col = () => getDB().collection('decks');

async function toDeck(d: any) {
  const songs = d.song_ids.length
    ? await getDB().collection('songs').find({ _id: { $in: d.song_ids }, user_id: d.user_id }, { projection: { title: 1, artist: 1, thumbnail: 1, category: 1, song_level: 1, status: 1 } }).toArray()
    : [];
  return {
    id: String(d._id),
    name: d.name,
    description: d.description ?? null,
    total_songs: songs.length,
    thumbnails: songs.map((s) => s.thumbnail).filter(Boolean).slice(0, 4),
    songs: songs.map((s) => ({ id: String(s._id), title: s.title, artist: s.artist, thumbnail_url: s.thumbnail ?? null, category: s.category ?? null, song_level: s.song_level ?? null, status: s.status })),
    created_at: d.created_at,
  };
}

const own = async (req: any) => {
  const id = oid(req.params.id);
  return id ? col().findOne({ _id: id, user_id: uid(req) }) : null;
};

decks.get('/', async (req, res) => {
  const list = await col().find({ user_id: uid(req) }).sort({ created_at: -1 }).toArray();
  return ok(res, await Promise.all(list.map(toDeck)));
});

decks.post('/', async (req, res) => {
  const { name, description } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || name.length > 80) return fail(res, 400, 'name wajib, maksimal 80 karakter');
  const d = { user_id: uid(req), name: name.trim(), description: typeof description === 'string' ? description.trim() : null, song_ids: [] as any[], created_at: new Date() };
  const r = await col().insertOne(d);
  return ok(res, await toDeck({ ...d, _id: r.insertedId }), 'Deck dibuat', 201);
});

decks.get('/:id', async (req, res) => {
  const d = await own(req);
  return d ? ok(res, await toDeck(d)) : fail(res, 404, 'Deck tidak ditemukan');
});

decks.put('/:id', async (req, res) => {
  const d = await own(req);
  if (!d) return fail(res, 404, 'Deck tidak ditemukan');
  const set: Record<string, unknown> = {};
  if (typeof req.body?.name === 'string' && req.body.name.trim()) set.name = req.body.name.trim();
  if (req.body?.description !== undefined) set.description = req.body.description ? String(req.body.description).trim() : null;
  if (!Object.keys(set).length) return fail(res, 400, 'Tidak ada yang diubah');
  const n = await col().findOneAndUpdate({ _id: d._id }, { $set: set }, { returnDocument: 'after' });
  return ok(res, await toDeck(n));
});

decks.delete('/:id', async (req, res) => {
  const d = await own(req);
  if (!d) return fail(res, 404, 'Deck tidak ditemukan');
  await col().deleteOne({ _id: d._id });
  return ok(res, null, 'Deck dihapus');
});

decks.post('/:id/songs', async (req, res) => {
  const d = await own(req);
  if (!d) return fail(res, 404, 'Deck tidak ditemukan');
  const sid = oid(req.body?.song_id);
  if (!sid || !(await getDB().collection('songs').findOne({ _id: sid, user_id: uid(req) }, { projection: { _id: 1 } }))) return fail(res, 404, 'Lagu tidak ditemukan');
  const n = await col().findOneAndUpdate({ _id: d._id }, { $addToSet: { song_ids: sid } }, { returnDocument: 'after' });
  return ok(res, await toDeck(n));
});

decks.delete('/:id/songs/:songId', async (req, res) => {
  const d = await own(req);
  const sid = oid(req.params.songId);
  if (!d || !sid) return fail(res, 404, 'Deck tidak ditemukan');
  await col().updateOne({ _id: d._id }, { $pull: { song_ids: sid } as any });
  return ok(res, null, 'Lagu dikeluarkan dari deck');
});
