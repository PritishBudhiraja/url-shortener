import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { connectRedis, disconnectRedis } from '../../src/redis/client.js';
import { buildUrlKey } from '../../src/repositories/url-repository.js';
import { buildUserUrlsKey } from '../../src/repositories/user-urls-repository.js';
import { cleanupStaleOwnership } from '../../src/scripts/cleanup-stale-ownership.js';
import { testEnv } from '../helpers/test-app.js';

describe('cleanupStaleOwnership', () => {
  const keyPrefix = `test:cleanup:${Date.now()}:`;
  const silentLogger = {
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  };

  beforeEach(async () => {
    await connectRedis(testEnv.REDIS_URL, silentLogger);
  });

  afterEach(async () => {
    await disconnectRedis();
  });

  it('removes set members whose url:{code} key no longer exists', async () => {
    const { getRedisClient } = await import('../../src/redis/client.js');
    const redis = getRedisClient();
    const staleCode = 'stale001';
    const liveCode = 'live001';

    await redis.sAdd(buildUserUrlsKey('user-cleanup', keyPrefix), [staleCode, liveCode]);
    await redis.set(buildUrlKey(liveCode, keyPrefix), 'https://example.com/live');

    const result = await cleanupStaleOwnership(keyPrefix);

    expect(result.staleMembersRemoved).toBe(1);
    expect(await redis.sMembers(buildUserUrlsKey('user-cleanup', keyPrefix))).toEqual([liveCode]);

    await redis.del([
      buildUserUrlsKey('user-cleanup', keyPrefix),
      buildUrlKey(liveCode, keyPrefix),
    ]);
  });
});
