import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getRedisClient } from '../../src/redis/client.js';
import { buildUrlKey } from '../../src/repositories/url-repository.js';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('URL routes (Phase 1)', () => {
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

  it('POST /urls creates a mapping and stores it in Redis', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/articles/redis-strings',
      },
    });

    expect(response.statusCode).toBe(201);

    const body = response.json<{
      code: string;
      originalUrl: string;
      meta: { ownerId: string; clickCount: number };
    }>();
    expect(body.originalUrl).toBe('https://example.com/articles/redis-strings');
    expect(body.code).toMatch(/^[0-9A-Za-z]{8}$/);
    expect(body.meta.ownerId).toBe('anonymous');
    expect(body.meta.clickCount).toBe(0);

    const redis = getRedisClient();
    const stored = await redis.get(buildUrlKey(body.code, keyPrefix));
    expect(stored).toBe('https://example.com/articles/redis-strings');
  });

  it('GET /urls/:code returns code, originalUrl, and ttlSeconds', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/lookup',
        expiresInSeconds: 300,
        ownerId: 'user-42',
        isPrivate: true,
      },
    });

    const { code } = createResponse.json<{ code: string }>();

    const lookupResponse = await app.inject({
      method: 'GET',
      url: `/urls/${code}`,
    });

    expect(lookupResponse.statusCode).toBe(200);
    expect(lookupResponse.json()).toMatchObject({
      code,
      originalUrl: 'https://example.com/lookup',
      meta: {
        ownerId: 'user-42',
        clickCount: 0,
        isPrivate: true,
      },
    });

    const body = lookupResponse.json<{ ttlSeconds: number }>();
    expect(body.ttlSeconds).toBeGreaterThan(0);
    expect(body.ttlSeconds).toBeLessThanOrEqual(300);
  });

  it('GET /urls/:code returns 404 for a missing code', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/urls/missing1',
    });

    expect(response.statusCode).toBe(404);
  });

  it('GET /:code redirects to the original URL', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.org/docs',
      },
    });

    const { code } = createResponse.json<{ code: string }>();

    const redirectResponse = await app.inject({
      method: 'GET',
      url: `/${code}`,
    });

    expect(redirectResponse.statusCode).toBe(302);
    expect(redirectResponse.headers.location).toBe('https://example.org/docs');
  });

  it('DELETE /urls/:code removes the mapping', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.net/delete-me',
      },
    });

    const { code } = createResponse.json<{ code: string }>();

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: `/urls/${code}`,
    });

    expect(deleteResponse.statusCode).toBe(204);

    const missingResponse = await app.inject({
      method: 'GET',
      url: `/${code}`,
    });

    expect(missingResponse.statusCode).toBe(404);
  });

  it('POST /urls rejects invalid URLs', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'not-a-url',
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: 'invalid_request',
    });
  });

  it('POST /urls stores expiration when expiresInSeconds is provided', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/expiring',
        expiresInSeconds: 120,
      },
    });

    expect(response.statusCode).toBe(201);

    const { code } = response.json<{ code: string; expiresInSeconds: number }>();
    expect(response.json()).toMatchObject({ expiresInSeconds: 120 });

    const redis = getRedisClient();
    const ttl = await redis.ttl(buildUrlKey(code, keyPrefix));

    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(120);
  });

  it('GET /:code returns 404 after the key expires', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/short-lived',
        expiresInSeconds: 1,
      },
    });

    const { code } = createResponse.json<{ code: string }>();

    await new Promise((resolve) => {
      setTimeout(resolve, 1_100);
    });

    const missingResponse = await app.inject({
      method: 'GET',
      url: `/${code}`,
    });

    expect(missingResponse.statusCode).toBe(404);
  });

  it('DELETE /urls/:code returns 404 for a missing code', async () => {
    const response = await app.inject({
      method: 'DELETE',
      url: '/urls/missing1',
    });

    expect(response.statusCode).toBe(404);
  });

  it('detects collisions with SET NX and still creates unique codes', async () => {
    const redis = getRedisClient();
    const occupiedCode = 'collision';

    await redis.set(buildUrlKey(occupiedCode, keyPrefix), 'https://occupied.example');

    const attempts: string[] = [];

    for (let index = 0; index < 5; index += 1) {
      const response = await app.inject({
        method: 'POST',
        url: '/urls',
        payload: {
          url: `https://example.com/collision-test-${index}`,
        },
      });

      expect(response.statusCode).toBe(201);
      attempts.push(response.json<{ code: string }>().code);
    }

    expect(new Set(attempts).size).toBe(attempts.length);
  });
});
