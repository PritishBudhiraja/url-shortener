import type { FastifyInstance } from 'fastify';
import type { CacheService } from '../services/cache-service.js';
import { parseOrReply, shortCodeParamsSchema } from '../utils/validation.js';

export function registerCacheRoutes(app: FastifyInstance, cacheService: CacheService): void {
  app.get('/cache/urls/:code/status', async (request, reply) => {
    const params = parseOrReply(reply, shortCodeParamsSchema, request.params);

    if (!params.success) {
      return params.reply;
    }

    const status = await cacheService.getUrlRecordCacheStatus(params.data.code);

    if (status === null) {
      return reply.status(404).send({
        error: 'not_found',
        message: 'Short URL not found or expired',
      });
    }

    return status;
  });
}
