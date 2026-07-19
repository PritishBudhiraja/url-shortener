import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getRedisClient } from '../../src/redis/client.js';
import {
  buildClickEventsStreamKey,
  CLICK_ANALYTICS_GROUP,
} from '../../src/repositories/click-events-repository.js';
import { hashIpAddress } from '../../src/utils/ip-hash.js';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('Click events stream (Phase 6)', () => {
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

  it('XADD appends a click event on redirect', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/stream' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({
      method: 'GET',
      url: `/${code}`,
      headers: { 'user-agent': 'StreamAgent/1.0', referer: 'https://google.com' },
    });

    const redis = getRedisClient();
    expect(await redis.xLen(buildClickEventsStreamKey(keyPrefix))).toBe(1);
  });

  it('GET /analytics/clicks returns newest events via XREVRANGE', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/stream-order' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({
      method: 'GET',
      url: `/${code}`,
      headers: { 'user-agent': 'first-stream-hit', referer: 'https://first.example' },
    });

    await app.inject({
      method: 'GET',
      url: `/${code}`,
      headers: { 'user-agent': 'second-stream-hit', referer: 'https://second.example' },
    });

    const eventsResponse = await app.inject({
      method: 'GET',
      url: `/analytics/clicks?limit=10&code=${code}`,
    });

    expect(eventsResponse.statusCode).toBe(200);

    const body = eventsResponse.json<{
      count: number;
      events: Array<{ id: string; code: string; userAgent: string }>;
    }>();

    expect(body.count).toBe(2);
    expect(body.events[0]?.userAgent).toBe('second-stream-hit');
    expect(body.events[1]?.userAgent).toBe('first-stream-hit');
    expect(body.events[0]?.code).toBe(code);
    expect(body.events[0]?.id).toMatch(/^\d+-\d+$/);
    expect(body.events[0]?.id.length).toBeGreaterThan(0);
  });

  it('GET /analytics/clicks/count returns XLEN', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/stream-count' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({ method: 'GET', url: `/${code}` });
    await app.inject({ method: 'GET', url: `/${code}` });

    const countResponse = await app.inject({
      method: 'GET',
      url: '/analytics/clicks/count',
    });

    expect(countResponse.json()).toEqual({ length: 2 });
  });

  it('POST /analytics/clicks/consume reads via XREADGROUP and ack removes pending', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/stream-consume' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({
      method: 'GET',
      url: `/${code}`,
      headers: { 'user-agent': 'consumer-test', referer: 'https://ref.example' },
    });

    const consumeResponse = await app.inject({
      method: 'POST',
      url: '/analytics/clicks/consume',
      payload: { consumer: 'worker-1', count: 5 },
    });

    expect(consumeResponse.statusCode).toBe(200);

    const consumed = consumeResponse.json<{
      consumerGroup: string;
      consumer: string;
      count: number;
      events: Array<{ id: string; ipHash: string }>;
    }>();

    expect(consumed.consumerGroup).toBe(CLICK_ANALYTICS_GROUP);
    expect(consumed.count).toBe(1);
    expect(consumed.events[0]?.ipHash).toBe(hashIpAddress('127.0.0.1'));

    const eventId = consumed.events[0]?.id;
    expect(eventId).toBeDefined();

    const ackResponse = await app.inject({
      method: 'POST',
      url: '/analytics/clicks/ack',
      payload: { ids: [eventId] },
    });

    expect(ackResponse.json()).toEqual({
      consumerGroup: CLICK_ANALYTICS_GROUP,
      acknowledged: 1,
    });
  });

  it('stream events survive DELETE /urls/:code (append-only log)', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/stream-persist' },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({ method: 'GET', url: `/${code}` });

    await app.inject({ method: 'DELETE', url: `/urls/${code}` });

    const redis = getRedisClient();
    expect(await redis.xLen(buildClickEventsStreamKey(keyPrefix))).toBe(1);
  });
});
