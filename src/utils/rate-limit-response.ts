import type { FastifyReply } from 'fastify';
import type { RateLimitResult } from '../types/rate-limit.js';

export function sendRateLimitExceeded(reply: FastifyReply, result: RateLimitResult): FastifyReply {
  const retryAfterSeconds = Math.max(Math.ceil((result.resetAtEpochMs - Date.now()) / 1000), 1);

  return reply
    .status(429)
    .header('Retry-After', String(retryAfterSeconds))
    .header('X-RateLimit-Limit', String(result.limit))
    .header('X-RateLimit-Remaining', String(result.remaining))
    .header('X-RateLimit-Reset', String(Math.floor(result.resetAtEpochMs / 1000)))
    .send({
      error: 'rate_limit_exceeded',
      message: `Rate limit exceeded for ${result.scope} requests`,
      scope: result.scope,
      limit: result.limit,
      remaining: result.remaining,
      resetAtEpochMs: result.resetAtEpochMs,
    });
}
