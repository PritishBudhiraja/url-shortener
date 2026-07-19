import { getRedisClient } from '../redis/client.js';

export type UrlRepository = {
  getOriginalUrl: (code: string) => Promise<string | null>;
  exists: (code: string) => Promise<boolean>;
  getTtlSeconds: (code: string) => Promise<number>;
};

export function buildUrlKey(code: string, keyPrefix = ''): string {
  return `${keyPrefix}url:{${code}}`;
}

export function createUrlRepository(keyPrefix = ''): UrlRepository {
  return {
    async getOriginalUrl(code: string): Promise<string | null> {
      const redis = getRedisClient();
      const key = buildUrlKey(code, keyPrefix);
      return redis.get(key);
    },

    async exists(code: string): Promise<boolean> {
      const redis = getRedisClient();
      const key = buildUrlKey(code, keyPrefix);
      const result = await redis.exists(key);
      return result === 1;
    },

    async getTtlSeconds(code: string): Promise<number> {
      const redis = getRedisClient();
      const key = buildUrlKey(code, keyPrefix);
      return redis.ttl(key);
    },
  };
}
