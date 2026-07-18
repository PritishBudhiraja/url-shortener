import { getRedisClient } from '../redis/client.js';
import type { RateLimitConfig, RateLimitResult, RateLimitScope } from '../types/rate-limit.js';
import { hashIpAddress } from '../utils/ip-hash.js';

export const DEFAULT_RATE_LIMIT_CONFIG: RateLimitConfig = {
  create: {
    limit: 20,
    windowSeconds: 60,
  },
  redirect: {
    limit: 60,
    windowSeconds: 60,
  },
};

export type RateLimitRepository = {
  consume: (scope: RateLimitScope, clientIp: string) => Promise<RateLimitResult>;
  peek: (scope: RateLimitScope, clientIp: string) => Promise<RateLimitResult>;
};

export function buildRateLimitKey(
  scope: RateLimitScope,
  identifier: string,
  windowId: number,
  keyPrefix = '',
): string {
  return `${keyPrefix}rate-limit:${scope}:{${identifier}}:${windowId}`;
}

function buildWindowId(epochSeconds: number, windowSeconds: number): number {
  return Math.floor(epochSeconds / windowSeconds);
}

function buildResetAtEpochMs(windowId: number, windowSeconds: number): number {
  return (windowId + 1) * windowSeconds * 1000;
}

function toRateLimitResult(
  scope: RateLimitScope,
  key: string,
  identifier: string,
  limit: number,
  count: number,
  windowSeconds: number,
  resetAtEpochMs: number,
): RateLimitResult {
  const remaining = Math.max(limit - count, 0);

  return {
    scope,
    key,
    identifier,
    limit,
    count,
    remaining,
    allowed: count <= limit,
    windowSeconds,
    resetAtEpochMs,
  };
}

export function createRateLimitRepository(
  keyPrefix = '',
  config: RateLimitConfig = DEFAULT_RATE_LIMIT_CONFIG,
  now: () => number = Date.now,
): RateLimitRepository {
  function resolveKey(
    scope: RateLimitScope,
    clientIp: string,
  ): {
    key: string;
    identifier: string;
    windowId: number;
    windowSeconds: number;
    limit: number;
    resetAtEpochMs: number;
  } {
    const { limit, windowSeconds } = config[scope];
    const identifier = hashIpAddress(clientIp);
    const epochSeconds = Math.floor(now() / 1000);
    const windowId = buildWindowId(epochSeconds, windowSeconds);
    const key = buildRateLimitKey(scope, identifier, windowId, keyPrefix);
    const resetAtEpochMs = buildResetAtEpochMs(windowId, windowSeconds);

    return {
      key,
      identifier,
      windowId,
      windowSeconds,
      limit,
      resetAtEpochMs,
    };
  }

  return {
    async consume(scope: RateLimitScope, clientIp: string): Promise<RateLimitResult> {
      const redis = getRedisClient();
      const resolved = resolveKey(scope, clientIp);
      const count = await redis.rateLimitConsume(resolved.key, resolved.windowSeconds);

      return toRateLimitResult(
        scope,
        resolved.key,
        resolved.identifier,
        resolved.limit,
        count,
        resolved.windowSeconds,
        resolved.resetAtEpochMs,
      );
    },

    async peek(scope: RateLimitScope, clientIp: string): Promise<RateLimitResult> {
      const redis = getRedisClient();
      const resolved = resolveKey(scope, clientIp);
      const rawCount = await redis.get(resolved.key);
      const count = rawCount === null ? 0 : Number.parseInt(rawCount, 10);

      return toRateLimitResult(
        scope,
        resolved.key,
        resolved.identifier,
        resolved.limit,
        count,
        resolved.windowSeconds,
        resolved.resetAtEpochMs,
      );
    },
  };
}
