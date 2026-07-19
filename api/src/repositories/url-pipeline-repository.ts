import { getRedisClient } from '../redis/client.js';
import type { ClickNotificationPayload } from '../types/notification.js';
import type {
  BatchUrlExistsResult,
  RedirectSideEffectsPipelineResult,
  UrlLookupPipelineResult,
  UrlRankPipelineResult,
} from '../types/pipeline.js';
import type { VisitRecord } from '../types/visit.js';
import { toCompactVisit } from '../types/visit.js';
import { buildClickEventsStreamKey, MAX_CLICK_EVENTS } from './click-events-repository.js';
import { buildLeaderboardKey } from './leaderboard-repository.js';
import {
  buildGlobalClicksChannel,
  buildUrlNotificationChannel,
  buildUserNotificationChannel,
} from './notifications-repository.js';
import { buildRecentVisitsKey, MAX_RECENT_VISITS } from './recent-visits-repository.js';
import { buildUrlMetaKey, parseHashMeta } from './url-meta-repository.js';
import { buildUrlKey } from './url-repository.js';

export type UrlPipelineRepository = {
  fetchUrlLookup: (code: string) => Promise<UrlLookupPipelineResult>;
  recordRedirectSideEffects: (
    code: string,
    ownerId: string,
    notificationPayload: ClickNotificationPayload,
    visit?: { record: VisitRecord; urlTtlSeconds?: number | undefined } | undefined,
  ) => Promise<RedirectSideEffectsPipelineResult>;
  batchUrlExists: (codes: string[]) => Promise<BatchUrlExistsResult>;
  fetchLeaderboardRank: (code: string) => Promise<UrlRankPipelineResult>;
};

export function createUrlPipelineRepository(keyPrefix = ''): UrlPipelineRepository {
  const leaderboardKey = buildLeaderboardKey(keyPrefix);
  const streamKey = buildClickEventsStreamKey(keyPrefix);
  const globalChannel = buildGlobalClicksChannel(keyPrefix);

  return {
    async fetchUrlLookup(code: string): Promise<UrlLookupPipelineResult> {
      const redis = getRedisClient();
      const urlKey = buildUrlKey(code, keyPrefix);
      const metaKey = buildUrlMetaKey(code, keyPrefix);

      const results = await redis.multi().get(urlKey).ttl(urlKey).hGetAll(metaKey).execAsPipeline();

      const originalUrl = results[0];
      const ttlSeconds = results[1];

      if (typeof originalUrl !== 'string' && originalUrl !== null) {
        throw new Error('fetchUrlLookup: unexpected GET reply');
      }

      if (typeof ttlSeconds !== 'number') {
        throw new Error('fetchUrlLookup: unexpected TTL reply');
      }

      const metaFieldsRaw = results[2];

      if (
        typeof metaFieldsRaw !== 'object' ||
        metaFieldsRaw === null ||
        Array.isArray(metaFieldsRaw) ||
        Buffer.isBuffer(metaFieldsRaw)
      ) {
        throw new Error('fetchUrlLookup: unexpected HGETALL reply');
      }

      const meta = parseHashMeta(metaFieldsRaw as unknown as Record<string, string>);

      return {
        originalUrl,
        ttlSeconds,
        meta,
        commandCount: 3,
      };
    },

    async recordRedirectSideEffects(
      code: string,
      ownerId: string,
      notificationPayload: ClickNotificationPayload,
      visit?: { record: VisitRecord; urlTtlSeconds?: number | undefined },
    ): Promise<RedirectSideEffectsPipelineResult> {
      const redis = getRedisClient();
      const multi = redis.multi();
      let commandCount = 0;

      if (visit !== undefined) {
        const visitsKey = buildRecentVisitsKey(code, keyPrefix);
        const payload = JSON.stringify(toCompactVisit(visit.record));

        multi.lPush(visitsKey, payload);
        multi.lTrim(visitsKey, 0, MAX_RECENT_VISITS - 1);
        commandCount += 2;

        if (visit.urlTtlSeconds !== undefined && visit.urlTtlSeconds > 0) {
          multi.expire(visitsKey, visit.urlTtlSeconds);
          commandCount += 1;
        }

        multi.xAdd(
          streamKey,
          '*',
          {
            code,
            timestamp: visit.record.timestamp,
            ipHash: visit.record.ipHash,
            userAgent: visit.record.userAgent,
            referrer: visit.record.referrer,
          },
          {
            TRIM: {
              strategy: 'MAXLEN',
              strategyModifier: '~',
              threshold: MAX_CLICK_EVENTS,
            },
          },
        );
        commandCount += 1;
      }

      const message = JSON.stringify(notificationPayload);

      multi.publish(globalChannel, message);
      multi.publish(buildUrlNotificationChannel(code, keyPrefix), message);
      multi.publish(buildUserNotificationChannel(ownerId, keyPrefix), message);
      commandCount += 3;

      await multi.execAsPipeline();

      return { commandCount };
    },

    async batchUrlExists(codes: string[]): Promise<BatchUrlExistsResult> {
      if (codes.length === 0) {
        return { codes, exists: [], commandCount: 0 };
      }

      const redis = getRedisClient();
      const multi = redis.multi();

      for (const code of codes) {
        multi.exists(buildUrlKey(code, keyPrefix));
      }

      const results = await multi.execAsPipeline();

      const exists = results.map((result) => {
        if (typeof result !== 'number') {
          throw new Error('batchUrlExists: unexpected EXISTS reply');
        }

        return result === 1;
      });

      return {
        codes,
        exists,
        commandCount: codes.length,
      };
    },

    async fetchLeaderboardRank(code: string): Promise<UrlRankPipelineResult> {
      const redis = getRedisClient();

      const results = await redis
        .multi()
        .zRevRank(leaderboardKey, code)
        .zScore(leaderboardKey, code)
        .execAsPipeline();

      const rankRaw = results[0];
      const score = results[1];

      if (rankRaw !== null && typeof rankRaw !== 'number') {
        throw new Error('fetchLeaderboardRank: unexpected ZREVRANK reply');
      }

      if (score !== null && typeof score !== 'number') {
        throw new Error('fetchLeaderboardRank: unexpected ZSCORE reply');
      }

      return {
        rank: rankRaw === null ? null : rankRaw + 1,
        score,
        commandCount: 2,
      };
    },
  };
}
