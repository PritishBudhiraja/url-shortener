import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getRedisClient } from '../../src/redis/client.js';
import { buildUrlRecordCacheKey } from '../../src/repositories/url-cache-repository.js';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('URL record cache (Phase 14)', () => {
  let context: TestAppContext;
  let app: FastifyInstance;
  let keyPrefix: string;

  beforeEach(async () => {
    context = await createTestApp({
      rateLimits: {
        create: { limit: 1000, windowSeconds: 60 },
        redirect: { limit: 1000, windowSeconds: 60 },
      },
    });
    app = context.app;
    keyPrefix = context.keyPrefix;
  });

  afterEach(async () => {
    await cleanupTestKeys(keyPrefix);
    await destroyTestApp(app);
  });

  it('GET /cache/urls/:code/status reports miss then hit after lookup', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/cache-aside' },
    });

    const { code } = createResponse.json<{ code: string }>();

    const missResponse = await app.inject({
      method: 'GET',
      url: `/cache/urls/${code}/status`,
    });

    expect(missResponse.statusCode).toBe(200);
    expect(missResponse.json()).toMatchObject({
      code,
      cached: false,
      ttlSeconds: -2,
    });

    await app.inject({ method: 'GET', url: `/urls/${code}` });

    const hitResponse = await app.inject({
      method: 'GET',
      url: `/cache/urls/${code}/status`,
    });

    expect(hitResponse.statusCode).toBe(200);
    expect(hitResponse.json()).toMatchObject({
      code,
      cached: true,
      ttlSeconds: expect.any(Number),
    });

    const ttlSeconds = hitResponse.json<{ ttlSeconds: number }>().ttlSeconds;
    expect(ttlSeconds).toBeGreaterThan(0);
    expect(ttlSeconds).toBeLessThanOrEqual(60);
  });

  it('PATCH /urls/:code/meta invalidates the cache entry', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/cache-invalidate' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({ method: 'GET', url: `/urls/${code}` });

    const redis = getRedisClient();
    expect(await redis.exists(buildUrlRecordCacheKey(code, keyPrefix))).toBe(1);

    await app.inject({
      method: 'PATCH',
      url: `/urls/${code}/meta`,
      payload: { isPrivate: true },
    });

    expect(await redis.exists(buildUrlRecordCacheKey(code, keyPrefix))).toBe(0);
  });

  it('DELETE /urls/:code removes the cache entry', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/cache-delete' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({ method: 'GET', url: `/urls/${code}` });

    const redis = getRedisClient();
    expect(await redis.exists(buildUrlRecordCacheKey(code, keyPrefix))).toBe(1);

    await app.inject({ method: 'DELETE', url: `/urls/${code}` });

    expect(await redis.exists(buildUrlRecordCacheKey(code, keyPrefix))).toBe(0);
  });
});
