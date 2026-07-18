import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getRedisClient } from '../../src/redis/client.js';
import { buildLeaderboardKey } from '../../src/repositories/leaderboard-repository.js';
import { buildRecentVisitsKey } from '../../src/repositories/recent-visits-repository.js';
import { buildUrlMetaKey } from '../../src/repositories/url-meta-repository.js';
import { buildUrlKey } from '../../src/repositories/url-repository.js';
import { buildUserUrlsKey } from '../../src/repositories/user-urls-repository.js';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('URL transactions (Phase 9)', () => {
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

  async function createUrl(ownerId = 'alice'): Promise<string> {
    const response = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/phase-9',
        ownerId,
      },
    });

    expect(response.statusCode).toBe(201);
    return response.json<{ code: string }>().code;
  }

  it('GET /urls/:code/counters reports meta and leaderboard in sync after redirects', async () => {
    const code = await createUrl();

    for (let index = 0; index < 7; index += 1) {
      const redirect = await app.inject({ method: 'GET', url: `/${code}` });
      expect(redirect.statusCode).toBe(302);
    }

    const counters = await app.inject({ method: 'GET', url: `/urls/${code}/counters` });

    expect(counters.statusCode).toBe(200);
    expect(counters.json()).toEqual({
      code,
      metaClickCount: 7,
      leaderboardScore: 7,
      inSync: true,
    });
  });

  it('DELETE /urls/:code removes url, meta, visits, leaderboard, and user set in one transaction', async () => {
    const code = await createUrl('bob');
    const redis = getRedisClient();

    await app.inject({ method: 'GET', url: `/${code}` });

    const deleteResponse = await app.inject({ method: 'DELETE', url: `/urls/${code}` });
    expect(deleteResponse.statusCode).toBe(204);

    expect(await redis.exists(buildUrlKey(code, keyPrefix))).toBe(0);
    expect(await redis.exists(buildUrlMetaKey(code, keyPrefix))).toBe(0);
    expect(await redis.exists(buildRecentVisitsKey(code, keyPrefix))).toBe(0);
    expect(await redis.zScore(buildLeaderboardKey(keyPrefix), code)).toBeNull();
    expect(await redis.sIsMember(buildUserUrlsKey('bob', keyPrefix), code)).toBe(0);
  });

  it('GET /urls/:code/counters returns 404 for missing URL', async () => {
    const response = await app.inject({ method: 'GET', url: '/urls/00000000/counters' });
    expect(response.statusCode).toBe(404);
  });
});
