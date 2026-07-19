import { getRedisClient } from '../redis/client.js';

export type CreateUrlOptions = {
  expiresInSeconds?: number | undefined;
};

export type UrlRepository = {
  createIfAbsent: (
    code: string,
    originalUrl: string,
    options?: CreateUrlOptions,
  ) => Promise<boolean>;
  getOriginalUrl: (code: string) => Promise<string | null>;
  exists: (code: string) => Promise<boolean>;
  deleteByCode: (code: string) => Promise<boolean>;
  getTtlSeconds: (code: string) => Promise<number>;
};

export function buildUrlKey(code: string, keyPrefix = ''): string {
  return `${keyPrefix}url:{${code}}`;
}

export function createUrlRepository(keyPrefix = ''): UrlRepository {
  return {
    async createIfAbsent(
      code: string,
      originalUrl: string,
      options?: CreateUrlOptions,
    ): Promise<boolean> {
      const redis = getRedisClient();
      const key = buildUrlKey(code, keyPrefix);

      const setOptions: {
        NX: true;
        EX?: number;
      } = { NX: true };

      if (options?.expiresInSeconds !== undefined) {
        setOptions.EX = options.expiresInSeconds;
      }

      const result = await redis.set(key, originalUrl, setOptions);

      return result === 'OK';
    },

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

    async deleteByCode(code: string): Promise<boolean> {
      const redis = getRedisClient();
      const key = buildUrlKey(code, keyPrefix);
      const deletedCount = await redis.del(key);
      return deletedCount === 1;
    },

    async getTtlSeconds(code: string): Promise<number> {
      const redis = getRedisClient();
      const key = buildUrlKey(code, keyPrefix);
      return redis.ttl(key);
    },
  };
}
