import client from 'prom-client';

export const registry = new client.Registry();
client.collectDefaultMetrics({ register: registry });

export const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Durasi request HTTP',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60],
  registers: [registry],
});

export const httpRequests = new client.Counter({
  name: 'http_requests_total',
  help: 'Jumlah request HTTP',
  labelNames: ['method', 'route', 'status'] as const,
  registers: [registry],
});

export const httpErrors = new client.Counter({
  name: 'http_request_errors_total',
  help: 'Jumlah respons 5xx',
  labelNames: ['method', 'route', 'status'] as const,
  registers: [registry],
});

export const jobStageDuration = new client.Histogram({
  name: 'job_stage_duration_seconds',
  help: 'Durasi per tahap job impor',
  labelNames: ['stage'] as const,
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60, 120],
  registers: [registry],
});

export const jobsFinished = new client.Counter({
  name: 'jobs_finished_total',
  help: 'Job selesai per hasil akhir',
  labelNames: ['result'] as const,
  registers: [registry],
});

let countsFn: () => Promise<Record<string, number>> = async () => ({});
export const setQueueCounts = (fn: typeof countsFn) => { countsFn = fn; };

/** Gauge panjang antrean; diisi saat scrape lewat `setQueueCounts`. */
export const queueLength = new client.Gauge({
  name: 'import_queue_length',
  help: 'Jumlah job di antrean BullMQ per state',
  labelNames: ['state'] as const,
  registers: [registry],
  async collect() {
    for (const [state, n] of Object.entries(await countsFn())) this.set({ state }, n);
  },
});
