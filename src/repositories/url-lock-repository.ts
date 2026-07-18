import { getRedisClient } from '../redis/client.js';
import type { UrlLockStatus } from '../types/lock.js';
import { DEFAULT_URL_LOCK_TTL_SECONDS } from '../types/lock.js';
import { generateLockToken } from '../utils/lock-token.js';

export type UrlLockRepository = {
  acquire: (code: string, token: string, ttlSeconds?: number | undefined) => Promise<boolean>;
  release: (code: string, token: string) => Promise<boolean>;
  getStatus: (code: string) => Promise<UrlLockStatus>;
  tryAcquire: (
    code: string,
    ttlSeconds?: number | undefined,
  ) => Promise<{
    acquired: boolean;
    token: string;
  }>;
};

export function buildUrlLockKey(code: string, keyPrefix = ''): string {
  return `${keyPrefix}lock:url:{${code}}`;
}

export function createUrlLockRepository(keyPrefix = ''): UrlLockRepository {
  return {
    async acquire(
      code: string,
      token: string,
      ttlSeconds: number = DEFAULT_URL_LOCK_TTL_SECONDS,
    ): Promise<boolean> {
      const redis = getRedisClient();
      const key = buildUrlLockKey(code, keyPrefix);
      const result = await redis.set(key, token, { NX: true, EX: ttlSeconds });
      return result === 'OK';
    },

    async release(code: string, token: string): Promise<boolean> {
      const redis = getRedisClient();
      const key = buildUrlLockKey(code, keyPrefix);
      return redis.releaseLock(key, token);
    },

    async getStatus(code: string): Promise<UrlLockStatus> {
      const redis = getRedisClient();
      const key = buildUrlLockKey(code, keyPrefix);
      const [holder, ttlSeconds] = await Promise.all([redis.get(key), redis.ttl(key)]);

      return {
        code,
        locked: holder !== null,
        ttlSeconds,
      };
    },

    async tryAcquire(code: string, ttlSeconds: number = DEFAULT_URL_LOCK_TTL_SECONDS) {
      const token = generateLockToken();
      const acquired = await this.acquire(code, token, ttlSeconds);
      return { acquired, token };
    },
  };
}
