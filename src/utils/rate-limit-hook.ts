import type { preHandlerHookHandler } from 'fastify';
import type { RateLimitService } from '../services/rate-limit-service.js';
import type { RateLimitScope } from '../types/rate-limit.js';
import { extractClientIp } from './client-ip.js';
import { sendRateLimitExceeded } from './rate-limit-response.js';

/**
 * Builds a reusable Fastify preHandler that consumes a rate-limit token for the
 * given scope and short-circuits with a 429 response when the limit is exceeded.
 */
export function createRateLimitPreHandler(
  rateLimitService: RateLimitService,
  scope: RateLimitScope,
): preHandlerHookHandler {
  return async (request, reply) => {
    const result = await rateLimitService.consumeRateLimit(scope, extractClientIp(request));

    if (!result.allowed) {
      return sendRateLimitExceeded(reply, result);
    }
  };
}
