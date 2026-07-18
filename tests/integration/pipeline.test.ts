import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('Pipelining (Phase 10)', () => {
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

  it('POST /pipeline/batch-exists checks many codes in one round trip', async () => {
    const createdCodes: string[] = [];

    for (let index = 0; index < 5; index += 1) {
      const response = await app.inject({
        method: 'POST',
        url: '/urls',
        payload: { url: `https://example.com/pipeline-${index}` },
      });

      createdCodes.push(response.json<{ code: string }>().code);
    }

    const response = await app.inject({
      method: 'POST',
      url: '/pipeline/batch-exists',
      payload: {
        codes: [...createdCodes, '00000000'],
      },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      codes: string[];
      exists: boolean[];
      commandCount: number;
      roundTrips: number;
    }>();

    expect(body.commandCount).toBe(6);
    expect(body.roundTrips).toBe(1);
    expect(body.exists.slice(0, 5)).toEqual([true, true, true, true, true]);
    expect(body.exists[5]).toBe(false);
  });

  it('redirect still records visits, stream events, and counter sync via pipeline side effects', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/pipeline-redirect' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({ method: 'GET', url: `/${code}` });
    await app.inject({ method: 'GET', url: `/${code}` });

    const visits = await app.inject({ method: 'GET', url: `/urls/${code}/visits` });
    expect(visits.json<{ count: number }>().count).toBe(2);

    const stream = await app.inject({ method: 'GET', url: '/analytics/clicks?limit=5' });
    expect(stream.json<{ count: number }>().count).toBeGreaterThanOrEqual(2);

    const counters = await app.inject({ method: 'GET', url: `/urls/${code}/counters` });
    expect(counters.json()).toMatchObject({
      metaClickCount: 2,
      leaderboardScore: 2,
      inSync: true,
    });
  });

  it('GET /urls/:code uses pipelined lookup (GET + TTL + HGETALL)', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/pipeline-lookup',
        ownerId: 'pipeliner',
        expiresInSeconds: 300,
      },
    });

    const { code } = createResponse.json<{ code: string }>();

    const record = await app.inject({ method: 'GET', url: `/urls/${code}` });

    expect(record.statusCode).toBe(200);
    expect(record.json()).toMatchObject({
      code,
      originalUrl: 'https://example.com/pipeline-lookup',
      meta: { ownerId: 'pipeliner', clickCount: 0 },
    });
    expect(record.json<{ ttlSeconds: number }>().ttlSeconds).toBeGreaterThan(0);
  });
});
