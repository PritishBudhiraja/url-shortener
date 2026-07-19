import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('Ops endpoints (Phase 15)', () => {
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

  it('GET /ops/readiness returns ready when Redis responds', async () => {
    const response = await app.inject({ method: 'GET', url: '/ops/readiness' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'ready',
      redis: 'connected',
      checks: {
        ping: true,
        memoryUnderLimit: true,
      },
    });
  });

  it('GET /ops/redis-info returns INFO summary fields', async () => {
    const response = await app.inject({ method: 'GET', url: '/ops/redis-info' });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      redisVersion: string;
      uptimeSeconds: number;
      connectedClients: number;
      usedMemoryHuman: string;
      totalKeysEstimate: number;
    }>();

    expect(body.redisVersion).toMatch(/^\d+\.\d+/);
    expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(body.connectedClients).toBeGreaterThan(0);
    expect(body.usedMemoryHuman.length).toBeGreaterThan(0);
    expect(body.totalKeysEstimate).toBeGreaterThanOrEqual(0);
  });

  it('GET /ops/keyspace scans keys under the test prefix', async () => {
    await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/keyspace' },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/ops/keyspace?prefix=${encodeURIComponent(keyPrefix)}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      prefix: keyPrefix,
      scannedKeys: expect.any(Number),
      patterns: expect.any(Array),
    });

    const body = response.json<{ scannedKeys: number }>();
    expect(body.scannedKeys).toBeGreaterThan(0);
  });
});
