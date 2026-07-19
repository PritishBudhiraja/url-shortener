import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getRedisClient } from '../../src/redis/client.js';
import { buildUrlLockKey } from '../../src/repositories/url-lock-repository.js';
import { generateLockToken } from '../../src/utils/lock-token.js';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('URL distributed locks (Phase 12)', () => {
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

  async function createUrl(): Promise<string> {
    const response = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/locked', ownerId: 'lock-user' },
    });

    expect(response.statusCode).toBe(201);
    return response.json<{ code: string }>().code;
  }

  it('GET /urls/:code/lock reports unlocked by default', async () => {
    const code = await createUrl();

    const response = await app.inject({ method: 'GET', url: `/urls/${code}/lock` });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      code,
      locked: false,
      ttlSeconds: -2,
    });
  });

  it('PATCH /urls/:code/meta returns 409 when lock is held', async () => {
    const code = await createUrl();
    const redis = getRedisClient();
    const lockKey = buildUrlLockKey(code, keyPrefix);
    const token = generateLockToken();

    await redis.set(lockKey, token, { EX: 30 });

    const response = await app.inject({
      method: 'PATCH',
      url: `/urls/${code}/meta`,
      payload: { isPrivate: true },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      error: 'resource_locked',
      code,
    });

    await redis.releaseLock(lockKey, token);
  });

  it('PATCH /urls/:code/meta acquires lock, updates, and releases', async () => {
    const code = await createUrl();

    const response = await app.inject({
      method: 'PATCH',
      url: `/urls/${code}/meta`,
      payload: { isPrivate: true },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      code,
      meta: { isPrivate: true },
    });

    const lockStatus = await app.inject({ method: 'GET', url: `/urls/${code}/lock` });
    expect(lockStatus.json<{ locked: boolean }>().locked).toBe(false);
  });

  it('DELETE /urls/:code returns 409 when lock is held', async () => {
    const code = await createUrl();
    const redis = getRedisClient();
    const lockKey = buildUrlLockKey(code, keyPrefix);
    const token = generateLockToken();

    await redis.set(lockKey, token, { EX: 30 });

    const response = await app.inject({ method: 'DELETE', url: `/urls/${code}` });

    expect(response.statusCode).toBe(409);

    await redis.releaseLock(lockKey, token);
  });
});
