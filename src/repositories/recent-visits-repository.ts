import { getRedisClient } from '../redis/client.js';
import {
  type CompactVisitRecord,
  fromCompactVisit,
  toCompactVisit,
  type VisitRecord,
} from '../types/visit.js';

export const MAX_RECENT_VISITS = 100;

export type RecentVisitsRepository = {
  recordVisit: (
    code: string,
    visit: VisitRecord,
    urlTtlSeconds?: number | undefined,
  ) => Promise<void>;
  listRecentVisits: (code: string, limit?: number | undefined) => Promise<VisitRecord[]>;
  countVisits: (code: string) => Promise<number>;
  deleteVisits: (code: string) => Promise<boolean>;
};

export function buildRecentVisitsKey(code: string, keyPrefix = ''): string {
  return `${keyPrefix}url:{${code}}:recent-visits`;
}

function parseVisitPayload(raw: string): VisitRecord | null {
  try {
    const parsed: unknown = JSON.parse(raw);

    if (typeof parsed !== 'object' || parsed === null) {
      return null;
    }

    const compact = parsed as Partial<CompactVisitRecord>;

    if (
      typeof compact.t !== 'string' ||
      typeof compact.ip !== 'string' ||
      typeof compact.ua !== 'string' ||
      typeof compact.ref !== 'string'
    ) {
      return null;
    }

    return fromCompactVisit({
      t: compact.t,
      ip: compact.ip,
      ua: compact.ua,
      ref: compact.ref,
    });
  } catch {
    return null;
  }
}

export function createRecentVisitsRepository(keyPrefix = ''): RecentVisitsRepository {
  return {
    async recordVisit(code: string, visit: VisitRecord, urlTtlSeconds?: number): Promise<void> {
      const redis = getRedisClient();
      const key = buildRecentVisitsKey(code, keyPrefix);
      const payload = JSON.stringify(toCompactVisit(visit));

      await redis.lPush(key, payload);
      await redis.lTrim(key, 0, MAX_RECENT_VISITS - 1);

      if (urlTtlSeconds !== undefined && urlTtlSeconds > 0) {
        await redis.expire(key, urlTtlSeconds);
      }
    },

    async listRecentVisits(code: string, limit = MAX_RECENT_VISITS): Promise<VisitRecord[]> {
      const redis = getRedisClient();
      const key = buildRecentVisitsKey(code, keyPrefix);
      const endIndex = Math.max(limit - 1, 0);
      const rawItems = await redis.lRange(key, 0, endIndex);

      return rawItems
        .map((item) => parseVisitPayload(item))
        .filter((item): item is VisitRecord => item !== null);
    },

    async countVisits(code: string): Promise<number> {
      const redis = getRedisClient();
      const key = buildRecentVisitsKey(code, keyPrefix);
      return redis.lLen(key);
    },

    async deleteVisits(code: string): Promise<boolean> {
      const redis = getRedisClient();
      const key = buildRecentVisitsKey(code, keyPrefix);
      const deletedCount = await redis.del(key);
      return deletedCount === 1;
    },
  };
}
