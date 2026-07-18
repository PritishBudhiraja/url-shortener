import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { connectRedis, disconnectRedis, getRedisClient } from '../../src/redis/client.js';
import { scanKeys } from '../../src/redis/scan-keys.js';
import { testEnv } from '../helpers/test-app.js';

describe('scanKeys', () => {
  const prefix = `test:scan:${Date.now()}:`;
  const silentLogger = {
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  };

  beforeEach(async () => {
    await connectRedis(testEnv.REDIS_URL, silentLogger);
    const redis = getRedisClient();

    for (let index = 0; index < 250; index += 1) {
      await redis.set(`${prefix}item:${index}`, 'value');
    }
  });

  afterEach(async () => {
    const redis = getRedisClient();
    const result = await scanKeys(redis, `${prefix}*`);

    if (result.keys.length > 0) {
      await redis.del(result.keys);
    }

    await disconnectRedis();
  });

  it('loops until cursor returns to 0 and collects every matching key', async () => {
    const redis = getRedisClient();
    const result = await scanKeys(redis, `${prefix}*`, { count: 50 });

    expect(result.iterations).toBeGreaterThan(1);
    expect(result.keys).toHaveLength(250);
    expect(new Set(result.keys).size).toBe(250);
    expect(result.batches.at(-1)?.cursorAfter).toBe('0');
  });
});
