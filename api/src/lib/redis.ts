import IORedis from 'ioredis';
import { config } from '../config';

/** `maxRetriesPerRequest: null` wajib untuk BullMQ Worker. */
export const redis = new IORedis(config.redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true });
redis.on('error', () => undefined);
