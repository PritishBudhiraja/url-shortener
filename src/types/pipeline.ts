import type { UrlMeta } from './url.js';

export type UrlLookupPipelineResult = {
  originalUrl: string | null;
  ttlSeconds: number;
  meta: UrlMeta | null;
  commandCount: number;
};

export type RedirectSideEffectsPipelineResult = {
  commandCount: number;
};

export type BatchUrlExistsResult = {
  codes: string[];
  exists: boolean[];
  commandCount: number;
};

export type UrlRankPipelineResult = {
  rank: number | null;
  score: number | null;
  commandCount: number;
};
