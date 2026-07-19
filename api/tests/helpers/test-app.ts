import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import type { Env } from '../../src/config/env.js';
import { connectRedis, disconnectRedis, getRedisClient } from '../../src/redis/client.js';
import { scanKeys } from '../../src/redis/scan-keys.js';
import type { RateLimitConfig } from '../../src/types/rate-limit.js';
import { resetRedisClientForTests } from './redis.js';

export const testEnv: Env = {
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: 0,
  LOG_LEVEL: 'silent',
  REDIS_URL: process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
  CORS_ORIGIN: undefined,
};

export function createTestKeyPrefix(): string {
  return `test:${randomUUID()}:`;
}

export type TestAppContext = {
  app: FastifyInstance;
  keyPrefix: string;
};

export type CreateTestAppOptions = {
  keyPrefix?: string | undefined;
  rateLimits?: RateLimitConfig | undefined;
};

export async function createTestApp(
  options: CreateTestAppOptions | string = {},
): Promise<TestAppContext> {
  await resetRedisClientForTests();
  const normalizedOptions = typeof options === 'string' ? { keyPrefix: options } : options;
  const keyPrefix = normalizedOptions.keyPrefix ?? createTestKeyPrefix();
  const app = await buildApp({
    env: testEnv,
    keyPrefix,
    rateLimits: normalizedOptions.rateLimits,
  });
  await connectRedis(testEnv.REDIS_URL, app.log);

  return { app, keyPrefix };
}

export async function cleanupTestKeys(prefix: string): Promise<void> {
  const redis = getRedisClient();
  const result = await scanKeys(redis, `${prefix}*`);

  if (result.keys.length > 0) {
    await redis.del(result.keys);
  }
}

export async function destroyTestApp(app: FastifyInstance): Promise<void> {
  await app.close();
  await disconnectRedis();
}
