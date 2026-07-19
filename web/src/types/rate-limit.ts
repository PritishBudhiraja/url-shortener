export type RateLimitScope = 'create' | 'redirect';

export type RateLimitResult = {
  scope: RateLimitScope;
  key: string;
  identifier: string;
  limit: number;
  count: number;
  remaining: number;
  allowed: boolean;
  windowSeconds: number;
  resetAtEpochMs: number;
};
