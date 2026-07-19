import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { connectRedis, getRedisClient, pingRedis } from '../../src/redis/client.js';
import { resetRedisClientForTests } from '../helpers/redis.js';
import {
  cleanupTestKeys,
  createTestApp,
  createTestKeyPrefix,
  destroyTestApp,
  testEnv,
} from '../helpers/test-app.js';

describe('Redis client', () => {
  let app: FastifyInstance;
  let keyPrefix: string;

  beforeEach(async () => {
    keyPrefix = createTestKeyPrefix();
    const context = await createTestApp(keyPrefix);
    app = context.app;
  });

  afterEach(async () => {
    await cleanupTestKeys(keyPrefix);
    await destroyTestApp(app);
  });

  it('reuses a single connection across multiple PING calls', async () => {
    const firstClient = getRedisClient();
    const firstPong = await pingRedis();
    const secondPong = await pingRedis();
    const secondClient = getRedisClient();

    expect(firstPong).toBe('PONG');
    expect(secondPong).toBe('PONG');
    expect(secondClient).toBe(firstClient);
  });

  it('connectRedis is idempotent when called twice', async () => {
    await resetRedisClientForTests();

    const first = await connectRedis(testEnv.REDIS_URL, app.log);
    const second = await connectRedis(testEnv.REDIS_URL, app.log);

    expect(second).toBe(first);
  });

  it('stores and reads a test key using the shared connection', async () => {
    const redis = getRedisClient();
    const key = `${keyPrefix}ping-proof`;

    await redis.set(key, 'alive');
    const value = await redis.get(key);

    expect(value).toBe('alive');
  });
});
