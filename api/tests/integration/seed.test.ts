import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('Seed endpoints', () => {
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

  it('GET /ops/seed/status returns unseeded state initially', async () => {
    const response = await app.inject({ method: 'GET', url: '/ops/seed/status' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      seeded: false,
      urlCount: 0,
      users: expect.any(Array),
    });
  });

  it('POST /ops/seed creates demo data and DELETE /ops/seed clears it', async () => {
    const seedResponse = await app.inject({ method: 'POST', url: '/ops/seed' });

    expect(seedResponse.statusCode).toBe(200);
    expect(seedResponse.json()).toMatchObject({
      urls: expect.any(Number),
      clicks: expect.any(Number),
      users: expect.any(Number),
    });

    const statusResponse = await app.inject({ method: 'GET', url: '/ops/seed/status' });
    expect(statusResponse.json()).toMatchObject({
      seeded: true,
      urlCount: expect.any(Number),
    });

    const clearResponse = await app.inject({ method: 'DELETE', url: '/ops/seed' });
    expect(clearResponse.statusCode).toBe(200);

    const clearedStatus = await app.inject({ method: 'GET', url: '/ops/seed/status' });
    expect(clearedStatus.json()).toMatchObject({
      seeded: false,
      urlCount: 0,
    });
  });
});
