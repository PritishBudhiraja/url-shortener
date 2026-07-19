import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { connectRedis, disconnectRedis } from '../../src/redis/client.js';
import { resetRedisClientForTests } from '../helpers/redis.js';
import { cleanupTestKeys, createTestKeyPrefix, testEnv } from '../helpers/test-app.js';

describe('Swagger docs', () => {
  const keyPrefix = createTestKeyPrefix();

  beforeEach(async () => {
    await resetRedisClientForTests();
  });

  afterEach(async () => {
    await cleanupTestKeys(keyPrefix);
    await disconnectRedis();
  });

  it('serves OpenAPI JSON and Swagger UI when not in test mode', async () => {
    const app = await buildApp({
      env: { ...testEnv, NODE_ENV: 'development' },
      keyPrefix,
    });

    await connectRedis(testEnv.REDIS_URL, app.log);

    const jsonResponse = await app.inject({ method: 'GET', url: '/docs/json' });
    expect(jsonResponse.statusCode).toBe(200);
    expect(jsonResponse.headers['content-type']).toContain('application/json');

    const body = jsonResponse.json<{ openapi?: string; info?: { title?: string } }>();
    expect(body.openapi).toMatch(/^3\./);
    expect(body.info?.title).toBeTruthy();

    const uiResponse = await app.inject({ method: 'GET', url: '/docs' });
    expect(uiResponse.statusCode).toBe(200);
    expect(uiResponse.headers['content-type']).toContain('text/html');

    await app.close();
  });
});
