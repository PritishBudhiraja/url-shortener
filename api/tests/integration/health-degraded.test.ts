import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { connectRedis, disconnectRedis } from '../../src/redis/client.js';
import {
  cleanupTestKeys,
  createTestApp,
  createTestKeyPrefix,
  destroyTestApp,
  testEnv,
} from '../helpers/test-app.js';

describe('GET /health degraded state', () => {
  let app: FastifyInstance;
  let keyPrefix: string;

  beforeEach(async () => {
    keyPrefix = createTestKeyPrefix();
    const context = await createTestApp(keyPrefix);
    app = context.app;
  });

  afterEach(async () => {
    if (!app) {
      return;
    }

    await connectRedis(testEnv.REDIS_URL, app.log);
    await cleanupTestKeys(keyPrefix);
    await destroyTestApp(app);
  });

  it('returns 503 when Redis is disconnected', async () => {
    await disconnectRedis();

    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      status: 'degraded',
      redis: 'disconnected',
    });
  });
});
