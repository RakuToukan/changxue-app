import { config } from './config';
import { buildApp } from './app';
import { connectDB, mongo } from './lib/db';
import { redis } from './lib/redis';
import { log } from './lib/log';
import { state } from './lib/state';
import { bindQueueGauge, queue, startWorker, stopWorker } from './queue';

async function main() {
  await connectDB();
  bindQueueGauge();
  startWorker();
  const server = buildApp().listen(config.port, () => log.info('listening', { port: config.port, concurrency: config.workerConcurrency }));

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    const t0 = Date.now();
    log.info('shutdown start', { signal });
    state.shuttingDown = true; // /readyz → 503 agar Service berhenti mengirim trafik
    const closed = new Promise<void>((r) => server.close(() => r()));
    server.closeIdleConnections();
    const { clean } = await stopWorker(config.shutdownTimeoutMs);
    log.info(clean ? 'worker drained' : 'worker timeout, active jobs abandoned (lock expires, pod lain mengambil)', { ms: Date.now() - t0 });
    await Promise.race([closed, new Promise((r) => setTimeout(r, 2000))]);
    server.closeAllConnections();
    await queue.close().catch(() => undefined);
    redis.disconnect();
    await mongo.close().catch(() => undefined);
    log.info('shutdown done', { ms: Date.now() - t0 });
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((e) => {
  log.error('fatal', { msg2: String(e?.message ?? e) });
  process.exit(1);
});
