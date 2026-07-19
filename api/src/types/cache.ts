import type { UrlRecord } from './url.js';

export const DEFAULT_URL_RECORD_CACHE_TTL_SECONDS = 60;

export type UrlRecordCacheStatus = {
  code: string;
  cached: boolean;
  ttlSeconds: number;
};

export type CachedUrlRecordLookup = {
  record: UrlRecord;
  cacheHit: boolean;
};
