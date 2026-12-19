import { Router } from 'express';
import { getDB, oid } from '../lib/db';
import { fail, ok } from '../lib/http';
import { requireAuth, uid } from '../lib/auth';

export const jobs = Router();
jobs.use(requireAuth);

jobs.get('/:id', async (req, res) => {
  const id = oid(req.params.id);
  const j = id && (await getDB().collection('jobs').findOne({ _id: id, user_id: uid(req) }));
  if (!j) return fail(res, 404, 'Job tidak ditemukan');
  return ok(res, {
    id: String(j._id),
    song_id: String(j.song_id),
    kind: j.kind,
    status: j.status,
    error_code: j.error_code ?? null,
    error_message: j.error_message ?? null,
    attempts: j.attempts,
    stage_timings: j.stage_timings ?? {},
    created_at: j.created_at,
    finished_at: j.finished_at ?? null,
  });
});
