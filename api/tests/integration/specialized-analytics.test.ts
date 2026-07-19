import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getRedisClient } from '../../src/redis/client.js';
import {
  buildDailyClickBitmapKey,
  buildGeoOriginsKey,
  buildUniqueVisitorsKey,
} from '../../src/repositories/specialized-analytics-repository.js';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('Specialized analytics (Phase 13)', () => {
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

  it('redirect records SETBIT + PFADD side effects', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/bitmap-hll' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({
      method: 'GET',
      url: `/${code}`,
      headers: { 'x-forwarded-for': '203.0.113.10' },
    });

    const redis = getRedisClient();
    const today = new Date().toISOString().slice(0, 10);
    const bitmapKey = buildDailyClickBitmapKey(today, keyPrefix);
    const hllKey = buildUniqueVisitorsKey(code, keyPrefix);

    expect(await redis.bitCount(bitmapKey)).toBeGreaterThan(0);
    expect(await redis.pfCount(hllKey)).toBeGreaterThan(0);
  });

  it('GET /analytics/daily-clicks returns BITCOUNT for the date', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/daily' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({
      method: 'GET',
      url: `/${code}`,
      headers: { 'x-forwarded-for': '198.51.100.22' },
    });

    const today = new Date().toISOString().slice(0, 10);
    const response = await app.inject({
      method: 'GET',
      url: `/analytics/daily-clicks?date=${today}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      date: today,
      activeSlots: expect.any(Number),
      bitmapKey: buildDailyClickBitmapKey(today, keyPrefix),
    });
  });

  it('GET /analytics/urls/:code/unique-visitors returns PFCOUNT estimate', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/unique' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({
      method: 'GET',
      url: `/${code}`,
      headers: { 'x-forwarded-for': '192.0.2.44' },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/analytics/urls/${code}/unique-visitors`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      code,
      estimatedUniqueVisitors: expect.any(Number),
      hyperLogLogKey: buildUniqueVisitorsKey(code, keyPrefix),
    });
  });

  it('POST /urls with coordinates stores GEOADD and nearby search works', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/geo',
        latitude: 37.7749,
        longitude: -122.4194,
      },
    });

    const { code } = createResponse.json<{ code: string }>();
    const redis = getRedisClient();
    const geoKey = buildGeoOriginsKey(keyPrefix);

    expect(await redis.zScore(geoKey, code)).not.toBeNull();

    const nearbyResponse = await app.inject({
      method: 'GET',
      url: '/analytics/geo/nearby?latitude=37.77&longitude=-122.42&radiusKm=50',
    });

    expect(nearbyResponse.statusCode).toBe(200);

    const body = nearbyResponse.json<{ entries: Array<{ code: string }> }>();
    expect(body.entries.map((entry) => entry.code)).toContain(code);
  });
});
