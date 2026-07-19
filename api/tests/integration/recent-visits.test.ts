import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getRedisClient } from '../../src/redis/client.js';
import {
  buildRecentVisitsKey,
  MAX_RECENT_VISITS,
} from '../../src/repositories/recent-visits-repository.js';
import { hashIpAddress } from '../../src/utils/ip-hash.js';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('Recent visits (Phase 4)', () => {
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

  it('records a visit on redirect using LPUSH', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/visits' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({
      method: 'GET',
      url: `/${code}`,
      headers: {
        'user-agent': 'Phase4TestAgent/1.0',
        referer: 'https://referrer.example/search',
      },
    });

    const redis = getRedisClient();
    const length = await redis.lLen(buildRecentVisitsKey(code, keyPrefix));
    expect(length).toBe(1);
  });

  it('GET /urls/:code/visits returns newest visits first via LRANGE', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/visit-order' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({
      method: 'GET',
      url: `/${code}`,
      headers: { 'user-agent': 'first-hit', referer: 'https://first.example' },
    });

    await app.inject({
      method: 'GET',
      url: `/${code}`,
      headers: { 'user-agent': 'second-hit', referer: 'https://second.example' },
    });

    const visitsResponse = await app.inject({
      method: 'GET',
      url: `/urls/${code}/visits`,
    });

    expect(visitsResponse.statusCode).toBe(200);

    const body = visitsResponse.json<{
      count: number;
      visits: Array<{ userAgent: string; referrer: string; ipHash: string }>;
    }>();

    expect(body.count).toBe(2);
    expect(body.visits[0]?.userAgent).toBe('second-hit');
    expect(body.visits[1]?.userAgent).toBe('first-hit');
    expect(body.visits[0]?.ipHash).toBe(hashIpAddress('127.0.0.1'));
  });

  it('LTRIM keeps only the latest 100 visits', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/trim-test' },
    });

    const { code } = createResponse.json<{ code: string }>();

    for (let index = 0; index < MAX_RECENT_VISITS + 5; index += 1) {
      await app.inject({
        method: 'GET',
        url: `/${code}`,
        headers: { 'user-agent': `agent-${index}` },
      });
    }

    const redis = getRedisClient();
    expect(await redis.lLen(buildRecentVisitsKey(code, keyPrefix))).toBe(MAX_RECENT_VISITS);

    const visitsResponse = await app.inject({
      method: 'GET',
      url: `/urls/${code}/visits?limit=1`,
    });

    expect(
      visitsResponse.json<{ visits: Array<{ userAgent: string }> }>().visits[0]?.userAgent,
    ).toBe(`agent-${MAX_RECENT_VISITS + 4}`);
  });

  it('DELETE /urls/:code removes the recent-visits list', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/delete-visits' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({ method: 'GET', url: `/${code}` });

    await app.inject({ method: 'DELETE', url: `/urls/${code}` });

    const redis = getRedisClient();
    expect(await redis.exists(buildRecentVisitsKey(code, keyPrefix))).toBe(0);
  });

  it('mirrors URL TTL onto recent-visits after a visit', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/visit-ttl',
        expiresInSeconds: 120,
      },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({ method: 'GET', url: `/${code}` });

    const redis = getRedisClient();
    const visitsTtl = await redis.ttl(buildRecentVisitsKey(code, keyPrefix));

    expect(visitsTtl).toBeGreaterThan(0);
    expect(visitsTtl).toBeLessThanOrEqual(120);
  });
});
