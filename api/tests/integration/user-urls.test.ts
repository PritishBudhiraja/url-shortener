import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getRedisClient } from '../../src/redis/client.js';
import { buildUserUrlsKey } from '../../src/repositories/user-urls-repository.js';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

describe('User URL ownership (Phase 3)', () => {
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

  it('POST /urls adds the code to user:{userId}:urls via SADD', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/owned',
        ownerId: 'user-alpha',
      },
    });

    const { code } = response.json<{ code: string }>();
    const redis = getRedisClient();
    const members = await redis.sMembers(buildUserUrlsKey('user-alpha', keyPrefix));

    expect(members).toContain(code);
  });

  it('GET /users/:userId/urls lists owned codes with SMEMBERS and SCARD', async () => {
    for (let index = 0; index < 3; index += 1) {
      await app.inject({
        method: 'POST',
        url: '/urls',
        payload: {
          url: `https://example.com/list-${index}`,
          ownerId: 'user-list',
        },
      });
    }

    const response = await app.inject({
      method: 'GET',
      url: '/users/user-list/urls',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      userId: 'user-list',
      count: 3,
    });
    expect(response.json<{ codes: string[] }>().codes).toHaveLength(3);
  });

  it('GET /users/:userId/urls/:code/owned checks membership with SISMEMBER', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/membership',
        ownerId: 'user-member',
      },
    });

    const { code } = createResponse.json<{ code: string }>();

    const ownedResponse = await app.inject({
      method: 'GET',
      url: `/users/user-member/urls/${code}/owned`,
    });

    expect(ownedResponse.json()).toEqual({
      userId: 'user-member',
      code,
      owned: true,
    });

    const notOwnedResponse = await app.inject({
      method: 'GET',
      url: `/users/other-user/urls/${code}/owned`,
    });

    expect(notOwnedResponse.json()).toMatchObject({ owned: false });
  });

  it('DELETE /urls/:code removes ownership with SREM', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/remove-owner',
        ownerId: 'user-delete',
      },
    });

    const { code } = createResponse.json<{ code: string }>();

    await app.inject({
      method: 'DELETE',
      url: `/urls/${code}`,
    });

    const redis = getRedisClient();
    expect(await redis.sIsMember(buildUserUrlsKey('user-delete', keyPrefix), code)).toBe(0);
  });

  it('SADD ignores duplicate members for the same user and code', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/unique-set',
        ownerId: 'user-dedupe',
      },
    });

    const { code } = createResponse.json<{ code: string }>();
    const redis = getRedisClient();
    const key = buildUserUrlsKey('user-dedupe', keyPrefix);

    const secondAdd = await redis.sAdd(key, code);
    expect(secondAdd).toBe(0);
    expect(await redis.sCard(key)).toBe(1);
  });

  it('compare endpoint supports SINTER, SUNION, and SDIFF', async () => {
    const createFor = async (ownerId: string, label: string): Promise<string> => {
      const response = await app.inject({
        method: 'POST',
        url: '/urls',
        payload: {
          url: `https://example.com/${ownerId}/${label}`,
          ownerId,
        },
      });

      return response.json<{ code: string }>().code;
    };

    const sharedCode = await createFor('user-a', 'shared');
    await createFor('user-a', 'only-a');
    await createFor('user-b', 'only-b');

    const redis = getRedisClient();
    await redis.sAdd(buildUserUrlsKey('user-b', keyPrefix), sharedCode);

    const intersection = await app.inject({
      method: 'GET',
      url: '/users/user-a/urls/compare/user-b?operation=intersection',
    });

    expect(intersection.json<{ codes: string[]; count: number }>()).toMatchObject({
      count: 1,
      codes: [sharedCode],
    });

    const union = await app.inject({
      method: 'GET',
      url: '/users/user-a/urls/compare/user-b?operation=union',
    });

    expect(union.json<{ count: number }>().count).toBe(3);

    const difference = await app.inject({
      method: 'GET',
      url: '/users/user-a/urls/compare/user-b?operation=difference',
    });

    expect(difference.json<{ count: number }>().count).toBe(1);
    expect(difference.json<{ codes: string[] }>().codes[0]).not.toBe(sharedCode);
  });

  it('GET /users/:userId/urls?activeOnly=true filters expired or missing URL keys', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/stale-filter',
        ownerId: 'user-active',
        expiresInSeconds: 1,
      },
    });

    expect(createResponse.statusCode).toBe(201);

    await new Promise((resolve) => {
      setTimeout(resolve, 1_100);
    });

    const allResponse = await app.inject({
      method: 'GET',
      url: '/users/user-active/urls',
    });

    expect(allResponse.json<{ count: number }>().count).toBe(1);

    const activeResponse = await app.inject({
      method: 'GET',
      url: '/users/user-active/urls?activeOnly=true',
    });

    expect(activeResponse.json()).toMatchObject({
      userId: 'user-active',
      count: 0,
      staleCount: 1,
      codes: [],
    });
  });
});
