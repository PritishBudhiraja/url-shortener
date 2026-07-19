import { getRedisClient } from '../redis/client.js';
import type {
  DeleteUrlTransactionResult,
  IncrementClickCountersResult,
  UrlCounterConsistency,
} from '../types/transaction.js';
import { buildLeaderboardKey } from './leaderboard-repository.js';
import { buildRecentVisitsKey } from './recent-visits-repository.js';
import { buildUrlMetaKey } from './url-meta-repository.js';
import { buildUrlKey } from './url-repository.js';
import { buildUserUrlsKey } from './user-urls-repository.js';

const MAX_WATCH_RETRIES = 5;

export type UrlTransactionsRepository = {
  incrementClickCountersAtomically: (
    code: string,
    updatedAt: string,
  ) => Promise<IncrementClickCountersResult>;
  deleteUrlAtomically: (code: string) => Promise<DeleteUrlTransactionResult>;
  getCounterConsistency: (code: string) => Promise<UrlCounterConsistency>;
};

export function createUrlTransactionsRepository(keyPrefix = ''): UrlTransactionsRepository {
  const leaderboardKey = buildLeaderboardKey(keyPrefix);

  return {
    async incrementClickCountersAtomically(
      code: string,
      updatedAt: string,
    ): Promise<IncrementClickCountersResult> {
      const redis = getRedisClient();
      const metaKey = buildUrlMetaKey(code, keyPrefix);

      const results = await redis
        .multi()
        .hIncrBy(metaKey, 'clickCount', 1)
        .hSet(metaKey, 'updatedAt', updatedAt)
        .zIncrBy(leaderboardKey, 1, code)
        .exec();

      if (results === null) {
        throw new Error('incrementClickCountersAtomically: unexpected null EXEC');
      }

      const metaClickCount = results[0];
      const leaderboardScore = results[2];

      if (typeof metaClickCount !== 'number' || typeof leaderboardScore !== 'number') {
        throw new Error('incrementClickCountersAtomically: unexpected EXEC reply shape');
      }

      return { metaClickCount, leaderboardScore };
    },

    async deleteUrlAtomically(code: string): Promise<DeleteUrlTransactionResult> {
      const redis = getRedisClient();
      const urlKey = buildUrlKey(code, keyPrefix);
      const metaKey = buildUrlMetaKey(code, keyPrefix);
      const visitsKey = buildRecentVisitsKey(code, keyPrefix);

      for (let attempt = 0; attempt < MAX_WATCH_RETRIES; attempt += 1) {
        await redis.watch(urlKey);

        const exists = await redis.exists(urlKey);

        if (exists === 0) {
          await redis.unwatch();
          return { deleted: false };
        }

        const ownerId = await redis.hGet(metaKey, 'ownerId');
        const multi = redis.multi();

        multi.del(urlKey);
        multi.del(metaKey);
        multi.del(visitsKey);
        multi.zRem(leaderboardKey, code);

        if (ownerId !== undefined && ownerId !== null) {
          multi.sRem(buildUserUrlsKey(ownerId, keyPrefix), code);
        }

        const results = await multi.exec();

        if (results === null) {
          continue;
        }

        const urlDeleted = results[0];

        return { deleted: Number(urlDeleted) === 1 };
      }

      throw new Error('deleteUrlAtomically: exceeded WATCH retries');
    },

    async getCounterConsistency(code: string): Promise<UrlCounterConsistency> {
      const redis = getRedisClient();
      const metaKey = buildUrlMetaKey(code, keyPrefix);

      const [clickCountRaw, leaderboardScore] = await Promise.all([
        redis.hGet(metaKey, 'clickCount'),
        redis.zScore(leaderboardKey, code),
      ]);

      const metaClickCount =
        clickCountRaw === null || clickCountRaw === undefined
          ? null
          : Number.parseInt(clickCountRaw, 10);

      const inSync =
        metaClickCount !== null && leaderboardScore !== null && metaClickCount === leaderboardScore;

      return {
        code,
        metaClickCount,
        leaderboardScore,
        inSync,
      };
    },
  };
}
