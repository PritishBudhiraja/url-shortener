import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getRedisClient } from '../../src/redis/client.js';
import { buildLeaderboardKey } from '../../src/repositories/leaderboard-repository.js';
import { buildUrlMetaKey } from '../../src/repositories/url-meta-repository.js';
import { buildUrlKey } from '../../src/repositories/url-repository.js';
import { buildUserUrlsKey } from '../../src/repositories/user-urls-repository.js';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('Lua scripts (Phase 11)', () => {
  let context: TestAppContext;
  let app: FastifyInstance;
  let keyPrefix: string;

  beforeEach(async () => {
    context = await createTestApp({
      rateLimits: {
        create: { limit: 100, windowSeconds: 60 },
        redirect: { limit: 100, windowSeconds: 60 },
      },
    });
    app = context.app;
    keyPrefix = context.keyPrefix;
  });

  afterEach(async () => {
    await cleanupTestKeys(keyPrefix);
    await destroyTestApp(app);
  });

  it('GET /lua/scripts lists registered script SHA1 hashes', async () => {
    const response = await app.inject({ method: 'GET', url: '/lua/scripts' });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      command: string;
      scripts: Array<{ name: string; sha1: string }>;
    }>();

    expect(body.command).toBe('EVALSHA');
    expect(body.scripts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'rateLimitConsume',
          sha1: expect.stringMatching(/^[a-f0-9]{40}$/),
        }),
        expect.objectContaining({
          name: 'createUrlAtomic',
          sha1: expect.stringMatching(/^[a-f0-9]{40}$/),
        }),
      ]),
    );
  });

  it('POST /urls runs createUrlAtomic Lua (SET NX + HSET + SADD + ZADD)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/lua-create',
        ownerId: 'lua-user',
        expiresInSeconds: 120,
      },
    });

    expect(response.statusCode).toBe(201);

    const { code } = response.json<{ code: string }>();
    const redis = getRedisClient();

    expect(await redis.get(buildUrlKey(code, keyPrefix))).toBe('https://example.com/lua-create');
    expect(await redis.hGet(buildUrlMetaKey(code, keyPrefix), 'ownerId')).toBe('lua-user');
    expect(await redis.sIsMember(buildUserUrlsKey('lua-user', keyPrefix), code)).toBe(1);
    expect(await redis.zScore(buildLeaderboardKey(keyPrefix), code)).toBe(0);
  });

  it('rate limit consume uses Lua INCR + EXPIRE atomically', async () => {
    await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/lua-rate' },
    });

    const status = await app.inject({
      method: 'GET',
      url: '/rate-limit/status?scope=create',
    });

    expect(status.json()).toMatchObject({ count: 1, allowed: true });

    const redis = getRedisClient();
    const key = status.json<{ key: string }>().key;
    expect(await redis.ttl(key)).toBeGreaterThan(0);
  });
});
