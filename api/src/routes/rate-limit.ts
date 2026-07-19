import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { RateLimitService } from '../services/rate-limit-service.js';
import { extractClientIp } from '../utils/client-ip.js';
import { parseOrReply } from '../utils/validation.js';

const statusQuerySchema = z.object({
  scope: z.enum(['create', 'redirect']),
});

export function registerRateLimitRoutes(
  app: FastifyInstance,
  rateLimitService: RateLimitService,
): void {
  app.get('/rate-limit/status', async (request, reply) => {
    const query = parseOrReply(reply, statusQuerySchema, request.query);

    if (!query.success) {
      return query.reply;
    }

    const clientIp = extractClientIp(request);

    return rateLimitService.peekRateLimit(query.data.scope, clientIp);
  });
}
