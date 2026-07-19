import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('GET /notifications/live', () => {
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

  it('returns 400 when url scope is missing code', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/notifications/live?scope=url',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: 'invalid_request',
      message: 'code is required when scope is url',
    });
  });

  it('returns 400 when user scope is missing userId', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/notifications/live?scope=user',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: 'invalid_request',
      message: 'userId is required when scope is user',
    });
  });
});
