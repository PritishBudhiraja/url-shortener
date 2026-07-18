import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getRedisClient } from '../../src/redis/client.js';
import { buildUrlMetaKey } from '../../src/repositories/url-meta-repository.js';
import { buildUrlKey } from '../../src/repositories/url-repository.js';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('URL metadata (Phase 2)', () => {
  let context: TestAppContext;
  let app: FastifyInstance;
  let keyPrefix: string;

  beforeEach(async () => {
    context = await createTestApp();
    app = context.app;
    keyPrefix = context.keyPrefix;
  });

  afterEach(async () => {
    await cleanupTestKeys(keyPrefix);
    await destroyTestApp(app);
  });

  it('POST /urls stores metadata in a Redis Hash', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/with-meta',
        ownerId: 'user-99',
        isPrivate: false,
      },
    });

    const { code } = response.json<{ code: string }>();
    const redis = getRedisClient();
    const meta = await redis.hGetAll(buildUrlMetaKey(code, keyPrefix));

    expect(meta).toMatchObject({
      ownerId: 'user-99',
      clickCount: '0',
      isPrivate: 'false',
    });
    expect(meta.createdAt).toBeTypeOf('string');
    expect(meta.updatedAt).toBeTypeOf('string');
  });

  it('GET /:code increments clickCount using HINCRBY', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/clicks',
      },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({ method: 'GET', url: `/${code}` });
    await app.inject({ method: 'GET', url: `/${code}` });

    const lookupResponse = await app.inject({
      method: 'GET',
      url: `/urls/${code}`,
    });

    expect(lookupResponse.json<{ meta: { clickCount: number } }>().meta.clickCount).toBe(2);
  });

  it('DELETE /urls/:code removes both the URL string and metadata hash', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/delete-both',
      },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({
      method: 'DELETE',
      url: `/urls/${code}`,
    });

    const redis = getRedisClient();
    expect(await redis.exists(buildUrlKey(code, keyPrefix))).toBe(0);
    expect(await redis.exists(buildUrlMetaKey(code, keyPrefix))).toBe(0);
  });

  it('applies matching TTL to url and meta keys at creation', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/synced-ttl',
        expiresInSeconds: 120,
      },
    });

    const { code } = createResponse.json<{ code: string }>();
    const redis = getRedisClient();

    const urlTtl = await redis.ttl(buildUrlKey(code, keyPrefix));
    const metaTtl = await redis.ttl(buildUrlMetaKey(code, keyPrefix));

    expect(urlTtl).toBeGreaterThan(0);
    expect(metaTtl).toBeGreaterThan(0);
    expect(Math.abs(urlTtl - metaTtl)).toBeLessThanOrEqual(1);
  });

  it('expires both keys together when TTL elapses', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/short-meta',
        expiresInSeconds: 1,
      },
    });

    const { code } = createResponse.json<{ code: string }>();

    await new Promise((resolve) => {
      setTimeout(resolve, 1_100);
    });

    const redis = getRedisClient();
    expect(await redis.exists(buildUrlKey(code, keyPrefix))).toBe(0);
    expect(await redis.exists(buildUrlMetaKey(code, keyPrefix))).toBe(0);
  });

  it('PATCH /urls/:code/meta updates isPrivate and preserves TTL', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/patch-me',
        expiresInSeconds: 120,
        isPrivate: false,
      },
    });

    const { code } = createResponse.json<{ code: string }>();
    const redis = getRedisClient();
    const metaKey = buildUrlMetaKey(code, keyPrefix);
    const ttlBefore = await redis.ttl(metaKey);

    const patchResponse = await app.inject({
      method: 'PATCH',
      url: `/urls/${code}/meta`,
      payload: { isPrivate: true },
    });

    expect(patchResponse.statusCode).toBe(200);
    expect(patchResponse.json()).toMatchObject({
      code,
      meta: { isPrivate: true },
    });

    const ttlAfter = await redis.ttl(metaKey);
    expect(ttlBefore).toBeGreaterThan(0);
    expect(ttlAfter).toBeGreaterThan(0);
    expect(Math.abs(ttlBefore - ttlAfter)).toBeLessThanOrEqual(2);
  });

  it('HMGET returns selected metadata fields without HGETALL', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/hmget',
        ownerId: 'user-hmget',
      },
    });

    const { code } = createResponse.json<{ code: string }>();
    const redis = getRedisClient();
    const values = await redis.hmGet(buildUrlMetaKey(code, keyPrefix), ['ownerId', 'clickCount']);

    expect(values).toEqual(['user-hmget', '0']);
  });
});
