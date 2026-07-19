import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getRedisClient } from '../../src/redis/client.js';
import { buildLeaderboardKey } from '../../src/repositories/leaderboard-repository.js';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('URL leaderboard (Phase 5)', () => {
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

  it('ZADD on create and ZINCRBY on redirect update the leaderboard', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/leader' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({ method: 'GET', url: `/${code}` });
    await app.inject({ method: 'GET', url: `/${code}` });

    const redis = getRedisClient();
    expect(await redis.zScore(buildLeaderboardKey(keyPrefix), code)).toBe(2);
  });

  it('GET /leaderboard/urls returns top URLs via ZREVRANGE', async () => {
    const createA = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/a' },
    });
    const createB = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/b' },
    });

    const codeA = createA.json<{ code: string }>().code;
    const codeB = createB.json<{ code: string }>().code;

    await app.inject({ method: 'GET', url: `/${codeA}` });
    await app.inject({ method: 'GET', url: `/${codeB}` });
    await app.inject({ method: 'GET', url: `/${codeB}` });
    await app.inject({ method: 'GET', url: `/${codeB}` });

    const response = await app.inject({
      method: 'GET',
      url: '/leaderboard/urls?limit=2',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      count: 2,
      entries: [
        { rank: 1, code: codeB, clickCount: 3 },
        { rank: 2, code: codeA, clickCount: 1 },
      ],
    });
  });

  it('GET /leaderboard/urls/:code/rank returns ZREVRANK-based rank', async () => {
    const createA = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/rank-a' },
    });
    const createB = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/rank-b' },
    });

    const codeA = createA.json<{ code: string }>().code;
    const codeB = createB.json<{ code: string }>().code;

    await app.inject({ method: 'GET', url: `/${codeB}` });
    await app.inject({ method: 'GET', url: `/${codeB}` });

    const rankResponse = await app.inject({
      method: 'GET',
      url: `/leaderboard/urls/${codeA}/rank`,
    });

    expect(rankResponse.json()).toMatchObject({
      code: codeA,
      rank: 2,
      clickCount: 0,
    });
  });

  it('GET /leaderboard/urls/:code/score returns ZSCORE', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/score' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({ method: 'GET', url: `/${code}` });

    const scoreResponse = await app.inject({
      method: 'GET',
      url: `/leaderboard/urls/${code}/score`,
    });

    expect(scoreResponse.json()).toEqual({
      code,
      clickCount: 1,
    });
  });

  it('GET /leaderboard/urls/by-score uses ZRANGEBYSCORE', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/by-score' },
    });

    const { code } = createResponse.json<{ code: string }>();

    for (let index = 0; index < 3; index += 1) {
      await app.inject({ method: 'GET', url: `/${code}` });
    }

    const response = await app.inject({
      method: 'GET',
      url: '/leaderboard/urls/by-score?minScore=3',
    });

    expect(response.json()).toEqual({
      minScore: 3,
      codes: [code],
      count: 1,
    });
  });

  it('DELETE /urls/:code removes the member with ZREM', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/remove-zset' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({ method: 'DELETE', url: `/urls/${code}` });

    const redis = getRedisClient();
    expect(await redis.zScore(buildLeaderboardKey(keyPrefix), code)).toBeNull();
  });
});
