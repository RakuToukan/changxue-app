import express from 'express';
import cors from 'cors';
import type { Request, Response, NextFunction } from 'express';
import { getDB, mongo } from './lib/db';
import { redis } from './lib/redis';
import { registry, httpDuration, httpRequests, httpErrors } from './lib/metrics';
import { log } from './lib/log';
import { state } from './lib/state';
import { fail } from './lib/http';
import { auth } from './routes/auth';
import { songs } from './routes/songs';
import { jobs } from './routes/jobs';
import { decks } from './routes/decks';
import { study } from './routes/study';
import { translateRoute } from './routes/translate';
import { docs } from './routes/docs';

const QUIET = new Set(['/healthz', '/readyz', '/metrics']);

export function buildApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json({ limit: '256kb' }));

  app.use((req: Request, res: Response, next: NextFunction) => {
    const t0 = process.hrtime.bigint();
    res.on('finish', () => {
      const sec = Number(process.hrtime.bigint() - t0) / 1e9;
      const route = req.route ? `${req.baseUrl}${req.route.path === '/' ? '' : req.route.path}` || '/' : 'unmatched';
      const labels = { method: req.method, route, status: String(res.statusCode) };
      httpDuration.observe(labels, sec);
      httpRequests.inc(labels);
      if (res.statusCode >= 500) httpErrors.inc(labels);
      if (!QUIET.has(req.path)) log.info('request', { route, method: req.method, status: res.statusCode, ms: Math.round(sec * 1000) });
    });
    next();
  });

  app.get('/healthz', (_req, res) => res.status(200).json({ status: 'ok' }));

  app.get('/readyz', async (_req, res) => {
    if (state.shuttingDown) return res.status(503).json({ status: 'shutting_down' });
    const within = <T>(p: Promise<T>) => Promise.race([p, new Promise<never>((_, r) => setTimeout(() => r(new Error('timeout')), 1500))]);
    const [m, r] = await Promise.allSettled([within(getDB().command({ ping: 1 })), within(redis.ping())]);
    const up = { mongo: m.status === 'fulfilled', redis: r.status === 'fulfilled' };
    return res.status(up.mongo && up.redis ? 200 : 503).json({ status: up.mongo && up.redis ? 'ready' : 'not_ready', ...up });
  });

  app.get('/metrics', async (_req, res) => {
    res.set('content-type', registry.contentType).send(await registry.metrics());
  });

  app.use('/docs', docs);
  app.use('/auth', auth);
  app.use('/songs', songs);
  app.use('/jobs', jobs);
  app.use('/decks', decks);
  app.use('/study', study);
  app.use('/translate', translateRoute);

  app.use((_req, res) => fail(res, 404, 'Route tidak ditemukan'));
  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    if (err?.type === 'entity.parse.failed') return fail(res, 400, 'JSON tidak valid');
    log.error('unhandled', { route: req.path, msg2: err?.message });
    res.status(500).json({ status: 'error', message: 'Kesalahan server' });
  });
  return app;
}

export { mongo };
