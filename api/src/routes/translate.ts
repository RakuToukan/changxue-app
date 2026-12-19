import { Router } from 'express';
import { fail, ok } from '../lib/http';
import { requireAuth } from '../lib/auth';
import * as nlp from '../lib/nlp';

export const translateRoute = Router();
translateRoute.use(requireAuth);

/** Terjemahan satu baris, sinkron: permintaan interaktif untuk load test dan fitur terjemah ulang di app. */
translateRoute.post('/line', async (req, res) => {
  const line = req.body?.line;
  if (typeof line !== 'string' || !line.trim() || line.length > 300) return fail(res, 400, 'line wajib, maksimal 300 karakter');
  try {
    const r = await nlp.translate([line]);
    return ok(res, { translation: r.translations[0] ?? null, meanings: r.meanings });
  } catch (e) {
    if (e instanceof nlp.NlpError) return fail(res, e.transient ? 503 : 502, 'Layanan terjemahan gagal', { code: e.code });
    throw e;
  }
});
