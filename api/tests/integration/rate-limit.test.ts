import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getRedisClient } from '../../src/redis/client.js';
import { buildRateLimitKey } from '../../src/repositories/rate-limit-repository.js';
import { hashIpAddress } from '../../src/utils/ip-hash.js';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

const TEST_RATE_LIMITS = {
  create: { limit: 2, windowSeconds: 60 },
  redirect: { limit: 3, windowSeconds: 60 },
} as const;

describe('Rate limiting (Phase 8)', () => {
  let context: TestAppContext;
  let app: FastifyInstance;
  let keyPrefix: string;

  beforeEach(async () => {
    context = await createTestApp({ rateLimits: TEST_RATE_LIMITS });
    app = context.app;
    keyPrefix = context.keyPrefix;
  });

  afterEach(async () => {
    await cleanupTestKeys(keyPrefix);
    await destroyTestApp(app);
  });

  it('INCR + EXPIRE tracks create requests per IP and returns 429 when exceeded', async () => {
    for (let index = 0; index < TEST_RATE_LIMITS.create.limit; index += 1) {
      const response = await app.inject({
        method: 'POST',
        url: '/urls',
        payload: { url: `https://example.com/create-${index}` },
      });

      expect(response.statusCode).toBe(201);
    }

    const blockedResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/create-blocked' },
    });

    expect(blockedResponse.statusCode).toBe(429);
    expect(blockedResponse.json()).toMatchObject({
      error: 'rate_limit_exceeded',
      scope: 'create',
      limit: TEST_RATE_LIMITS.create.limit,
      remaining: 0,
    });
    expect(blockedResponse.headers['retry-after']).toBeDefined();
  });

  it('INCR + EXPIRE tracks redirect requests per IP and returns 429 when exceeded', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/rate-redirect' },
    });

    const { code } = createResponse.json<{ code: string }>();

    for (let index = 0; index < TEST_RATE_LIMITS.redirect.limit; index += 1) {
      const response = await app.inject({
        method: 'GET',
        url: `/${code}`,
      });

      expect(response.statusCode).toBe(302);
    }

    const blockedResponse = await app.inject({
      method: 'GET',
      url: `/${code}`,
    });

    expect(blockedResponse.statusCode).toBe(429);
    expect(blockedResponse.json()).toMatchObject({
      error: 'rate_limit_exceeded',
      scope: 'redirect',
      limit: TEST_RATE_LIMITS.redirect.limit,
    });
  });

  it('GET /rate-limit/status peeks current counter via GET without consuming', async () => {
    await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/status' },
    });

    const statusResponse = await app.inject({
      method: 'GET',
      url: '/rate-limit/status?scope=create',
    });

    expect(statusResponse.statusCode).toBe(200);
    expect(statusResponse.json()).toMatchObject({
      scope: 'create',
      limit: TEST_RATE_LIMITS.create.limit,
      count: 1,
      remaining: 1,
      allowed: true,
    });

    const redis = getRedisClient();
    const identifier = hashIpAddress('127.0.0.1');
    const windowId = Math.floor(
      Math.floor(Date.now() / 1000) / TEST_RATE_LIMITS.create.windowSeconds,
    );
    const key = buildRateLimitKey('create', identifier, windowId, keyPrefix);
    expect(await redis.ttl(key)).toBeGreaterThan(0);
  });
});
