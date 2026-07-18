export type RateLimitScope = 'create' | 'redirect';

export type RateLimitScopeConfig = {
  limit: number;
  windowSeconds: number;
};

export type RateLimitConfig = Record<RateLimitScope, RateLimitScopeConfig>;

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
