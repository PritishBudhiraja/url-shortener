import { createUrlAtomicScript } from './create-url-atomic.js';
import { rateLimitConsumeScript } from './rate-limit-consume.js';
import { releaseLockScript } from './release-lock.js';

export const redisScripts = {
  rateLimitConsume: rateLimitConsumeScript,
  createUrlAtomic: createUrlAtomicScript,
  releaseLock: releaseLockScript,
} as const;

export type AppRedisScripts = typeof redisScripts;
