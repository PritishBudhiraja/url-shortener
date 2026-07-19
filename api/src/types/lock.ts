import type { UrlRecord } from './url.js';

export type UrlLockStatus = {
  code: string;
  locked: boolean;
  ttlSeconds: number;
};

export type UrlLockAcquireResult = {
  acquired: boolean;
  token: string;
  key: string;
  ttlSeconds: number;
};

export type DeleteUrlResult = 'deleted' | 'not_found' | 'locked';

export type UpdateUrlMetaResult =
  | { status: 'ok'; record: UrlRecord }
  | { status: 'not_found' }
  | { status: 'locked' };

export const DEFAULT_URL_LOCK_TTL_SECONDS = 10;
