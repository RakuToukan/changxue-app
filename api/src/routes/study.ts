import { Router } from 'express';
import { clipRange } from '../lib/audio';
import { ObjectId } from 'mongodb';
import { getDB, oid } from '../lib/db';
import { fail, ok } from '../lib/http';
import { requireAuth, uid } from '../lib/auth';
import { isRating, sm2 } from '../lib/sm2';

export const study = Router();
study.use(requireAuth);

const HAN = /[\u3400-\u9fff]/;
const EPOCH = new Date(0);
const DAY = 86400000;

/** Satu kartu per kata unik per lagu; dibuat saat sesi pertama dimulai. */
async function materialize(userId: string, songIds: ObjectId[]) {
  const songs = await getDB().collection('songs').find({ _id: { $in: songIds }, user_id: userId, status: 'ready' }).toArray();
  const ops: any[] = [];
  for (const s of songs) {
    const seen = new Set<string>();
    for (const l of s.lines ?? []) {
      for (const t of l.tokens ?? []) {
        if (!HAN.test(t.hanzi) || seen.has(t.hanzi)) continue;
        seen.add(t.hanzi);
        ops.push({
          updateOne: {
            filter: { user_id: userId, song_id: s._id, hanzi: t.hanzi },
            update: { $setOnInsert: { line_index: l.index, ease: 2.5, interval: 0, repetitions: 0, next_review_at: EPOCH, created_at: new Date() } },
            upsert: true,
          },
        });
      }
    }
  }
  if (ops.length) await getDB().collection('study_cards').bulkWrite(ops, { ordered: false });
  return songs.map((s) => s._id);
}

async function view(cards: any[]) {
  const songs = await getDB().collection('songs').find({ _id: { $in: [...new Set(cards.map((c) => String(c.song_id)))].map((s) => new ObjectId(s)) } }).toArray();
  const byId = new Map(songs.map((s) => [String(s._id), s]));
  return cards.map((c) => {
    const s = byId.get(String(c.song_id));
    const line = s?.lines?.[c.line_index];
    const tok = line?.tokens?.find((t: any) => t.hanzi === c.hanzi);
    return {
      card_id: String(c._id),
      hanzi: c.hanzi,
      pinyin: tok?.pinyin ?? '',
      meaning_id: tok?.meaning_id ?? null,
      hsk_level: tok?.hsk_level ?? null,
      line_text: line?.text ?? '',
      line_tokens: (line?.tokens ?? []).map((t: any) => ({ hanzi: t.hanzi, pinyin: t.pinyin ?? '' })),
      line_translation: line?.translation_id ?? null,
      audio: s?.audio?.status === 'ready' && line ? { url: `/songs/${String(c.song_id)}/audio`, ...clipRange(s.lines, c.line_index), offset: s.audio_offset ?? 0 } : null,
      song_id: String(c.song_id),
      song_title: s?.title ?? '',
      repetitions: c.repetitions,
      next_review_at: c.next_review_at,
    };
  });
}

study.post('/session', async (req, res) => {
  const userId = uid(req);
  const db = getDB();
  const limit = Math.min(50, Math.max(1, Number(req.body?.limit) || 20));
  let session: any = null;

  if (req.body?.session_id) {
    const id = oid(req.body.session_id);
    session = id && (await db.collection('study_sessions').findOne({ _id: id, user_id: userId }));
    if (!session) return fail(res, 404, 'Sesi tidak ditemukan');
  } else {
    let songIds: ObjectId[];
    if (req.body?.song_id) {
      const s = oid(req.body.song_id);
      if (!s) return fail(res, 400, 'song_id tidak valid');
      songIds = [s];
    } else if (req.body?.deck_id) {
      const d = oid(req.body.deck_id);
      const deck = d && (await db.collection('decks').findOne({ _id: d, user_id: userId }));
      if (!deck) return fail(res, 404, 'Deck tidak ditemukan');
      songIds = deck.song_ids;
    } else {
      songIds = (await db.collection('songs').find({ user_id: userId, status: 'ready' }, { projection: { _id: 1 } }).toArray()).map((s) => s._id);
    }
    songIds = await materialize(userId, songIds);
    const r = await db.collection('study_sessions').insertOne({ user_id: userId, song_ids: songIds, served: [], reviewed: [], created_at: new Date() });
    session = { _id: r.insertedId, song_ids: songIds, served: [] };
  }

  const cards = await db.collection('study_cards')
    .find({ user_id: userId, song_id: { $in: session.song_ids }, next_review_at: { $lte: new Date() }, _id: { $nin: session.served } })
    .sort({ repetitions: -1, next_review_at: 1 })
    .limit(limit)
    .toArray();
  if (cards.length) await db.collection('study_sessions').updateOne({ _id: session._id }, { $addToSet: { served: { $each: cards.map((c) => c._id) } } });
  return ok(res, { session_id: String(session._id), cards: await view(cards) });
});

study.post('/review', async (req, res) => {
  const { session_id, card_id, rating } = req.body ?? {};
  const sid = oid(session_id);
  const cid = oid(card_id);
  if (!sid || !cid || !isRating(rating)) return fail(res, 400, 'session_id, card_id, dan rating (again|hard|good|easy) wajib');
  const db = getDB();
  const userId = uid(req);
  const card = await db.collection('study_cards').findOne({ _id: cid, user_id: userId });
  if (!card) return fail(res, 404, 'Kartu tidak ditemukan');
  // Satu review per kartu per sesi; $ne membuat pengecekan dan penandaan atomik.
  const claimed = await db.collection('study_sessions').updateOne({ _id: sid, user_id: userId, served: cid, reviewed: { $ne: cid } }, { $addToSet: { reviewed: cid } });
  if (!claimed.modifiedCount) return fail(res, 409, 'Kartu sudah dinilai di sesi ini atau tidak ada di sesi');

  const n = sm2({ ease: card.ease, interval: card.interval, repetitions: card.repetitions }, rating);
  const next = new Date(Date.now() + n.interval * DAY);
  await db.collection('study_cards').updateOne({ _id: cid }, { $set: { ...n, next_review_at: next, last_review_at: new Date() } });
  return ok(res, { interval_days: n.interval, ease: Number(n.ease.toFixed(2)), repetitions: n.repetitions, next_review_at: next });
});
