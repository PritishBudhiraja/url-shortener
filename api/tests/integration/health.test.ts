import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cleanupTestKeys,
  createTestApp,
  createTestKeyPrefix,
  destroyTestApp,
} from '../helpers/test-app.js';

describe('GET /health', () => {
  let app: FastifyInstance;
  let keyPrefix: string;

  beforeEach(async () => {
    keyPrefix = createTestKeyPrefix();
    const context = await createTestApp(keyPrefix);
    app = context.app;
  });

  afterEach(async () => {
    await cleanupTestKeys(keyPrefix);
    await destroyTestApp(app);
  });

  it('returns 200 when Redis responds to PING', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/health',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: 'ok',
      redis: 'connected',
    });
  });
});
