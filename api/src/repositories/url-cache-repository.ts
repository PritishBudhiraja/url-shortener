import { getRedisClient } from '../redis/client.js';
import type { UrlRecordCacheStatus } from '../types/cache.js';
import { DEFAULT_URL_RECORD_CACHE_TTL_SECONDS } from '../types/cache.js';
import type { UrlRecord } from '../types/url.js';

export type UrlCacheRepository = {
  get: (code: string) => Promise<UrlRecord | null>;
  set: (record: UrlRecord, ttlSeconds?: number) => Promise<void>;
  invalidate: (code: string) => Promise<void>;
  getStatus: (code: string) => Promise<UrlRecordCacheStatus>;
};

export function buildUrlRecordCacheKey(code: string, keyPrefix = ''): string {
  return `${keyPrefix}cache:url-record:{${code}}`;
}

export function createUrlCacheRepository(keyPrefix = ''): UrlCacheRepository {
  return {
    async get(code: string): Promise<UrlRecord | null> {
      const redis = getRedisClient();
      const key = buildUrlRecordCacheKey(code, keyPrefix);
      const raw = await redis.get(key);

      if (raw === null) {
        return null;
      }

      try {
        const parsed: unknown = JSON.parse(raw);

        if (typeof parsed !== 'object' || parsed === null) {
          return null;
        }

        return parsed as UrlRecord;
      } catch {
        return null;
      }
    },

    async set(
      record: UrlRecord,
      ttlSeconds: number = DEFAULT_URL_RECORD_CACHE_TTL_SECONDS,
    ): Promise<void> {
      const redis = getRedisClient();
      const key = buildUrlRecordCacheKey(record.code, keyPrefix);
      await redis.set(key, JSON.stringify(record), { EX: ttlSeconds });
    },

    async invalidate(code: string): Promise<void> {
      const redis = getRedisClient();
      const key = buildUrlRecordCacheKey(code, keyPrefix);
      await redis.del(key);
    },

    async getStatus(code: string): Promise<UrlRecordCacheStatus> {
      const redis = getRedisClient();
      const key = buildUrlRecordCacheKey(code, keyPrefix);
      const [raw, ttlSeconds] = await Promise.all([redis.get(key), redis.ttl(key)]);

      return {
        code,
        cached: raw !== null,
        ttlSeconds,
      };
    },
  };
}
