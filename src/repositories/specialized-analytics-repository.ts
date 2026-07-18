import { GEO_REPLY_WITH } from 'redis';
import { getRedisClient } from '../redis/client.js';
import type {
  DailyClickBitmapResult,
  GeoNearbyEntry,
  GeoNearbyResult,
  UniqueVisitorsResult,
} from '../types/specialized-analytics.js';

export const DAILY_BITMAP_SLOTS = 65_536;

export type SpecializedAnalyticsRepository = {
  recordRedirectVisit: (code: string, ipHash: string, date?: string) => Promise<void>;
  recordUrlOrigin: (code: string, longitude: number, latitude: number) => Promise<void>;
  getDailyClickBitmap: (date?: string) => Promise<DailyClickBitmapResult>;
  getUniqueVisitorEstimate: (code: string) => Promise<UniqueVisitorsResult>;
  findNearbyUrls: (
    longitude: number,
    latitude: number,
    radiusKm: number,
    limit?: number,
  ) => Promise<GeoNearbyResult>;
  removeUrlOrigin: (code: string) => Promise<void>;
};

export function buildDailyClickBitmapKey(date: string, keyPrefix = ''): string {
  return `${keyPrefix}bitmap:daily-clicks:{${date}}`;
}

export function buildUniqueVisitorsKey(code: string, keyPrefix = ''): string {
  return `${keyPrefix}hll:unique-visitors:{${code}}`;
}

export function buildGeoOriginsKey(keyPrefix = ''): string {
  return `${keyPrefix}geo:url-origins`;
}

function formatDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function bitmapOffsetFromIpHash(ipHash: string): number {
  const slice = ipHash.slice(0, 8);
  return Number.parseInt(slice, 16) % DAILY_BITMAP_SLOTS;
}

export function createSpecializedAnalyticsRepository(
  keyPrefix = '',
): SpecializedAnalyticsRepository {
  const geoKey = buildGeoOriginsKey(keyPrefix);

  return {
    async recordRedirectVisit(code: string, ipHash: string, date?: string): Promise<void> {
      const redis = getRedisClient();
      const day = date ?? formatDateUtc(new Date());
      const bitmapKey = buildDailyClickBitmapKey(day, keyPrefix);
      const hllKey = buildUniqueVisitorsKey(code, keyPrefix);
      const offset = bitmapOffsetFromIpHash(ipHash);

      await redis
        .multi()
        .setBit(bitmapKey, offset, 1)
        .pfAdd(hllKey, ipHash)
        .expire(bitmapKey, 86_400 * 8)
        .execAsPipeline();
    },

    async recordUrlOrigin(code: string, longitude: number, latitude: number): Promise<void> {
      const redis = getRedisClient();
      await redis.geoAdd(geoKey, {
        longitude,
        latitude,
        member: code,
      });
    },

    async getDailyClickBitmap(date?: string): Promise<DailyClickBitmapResult> {
      const redis = getRedisClient();
      const day = date ?? formatDateUtc(new Date());
      const bitmapKey = buildDailyClickBitmapKey(day, keyPrefix);
      const activeSlots = await redis.bitCount(bitmapKey);

      return {
        date: day,
        activeSlots,
        bitmapKey,
      };
    },

    async getUniqueVisitorEstimate(code: string): Promise<UniqueVisitorsResult> {
      const redis = getRedisClient();
      const hyperLogLogKey = buildUniqueVisitorsKey(code, keyPrefix);
      const estimatedUniqueVisitors = await redis.pfCount(hyperLogLogKey);

      return {
        code,
        estimatedUniqueVisitors,
        hyperLogLogKey,
      };
    },

    async findNearbyUrls(
      longitude: number,
      latitude: number,
      radiusKm: number,
      limit = 20,
    ): Promise<GeoNearbyResult> {
      const redis = getRedisClient();
      const raw = await redis.geoRadiusWith(
        geoKey,
        { longitude, latitude },
        radiusKm,
        'km',
        [GEO_REPLY_WITH.DISTANCE, GEO_REPLY_WITH.COORDINATES],
        { COUNT: limit, SORT: 'ASC' },
      );

      const entries: GeoNearbyEntry[] = raw.map((item) => ({
        code: item.member,
        distanceKm: Number(item.distance ?? 0),
        longitude: Number(item.coordinates?.longitude ?? 0),
        latitude: Number(item.coordinates?.latitude ?? 0),
      }));

      return {
        longitude,
        latitude,
        radiusKm,
        entries,
        count: entries.length,
      };
    },

    async removeUrlOrigin(code: string): Promise<void> {
      const redis = getRedisClient();
      await redis.zRem(geoKey, code);
    },
  };
}
