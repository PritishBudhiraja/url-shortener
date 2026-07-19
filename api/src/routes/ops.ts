import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { OpsService } from '../services/ops-service.js';
import type { SeedService } from '../services/seed-service.js';
import { parseOrReply } from '../utils/validation.js';

const keyspaceQuerySchema = z.object({
  prefix: z.string().optional(),
});

export function registerOpsRoutes(
  app: FastifyInstance,
  opsService: OpsService,
  seedService: SeedService,
): void {
  app.get('/ops/readiness', async () => {
    return opsService.getReadiness();
  });

  app.get('/ops/redis-info', async () => {
    return opsService.getRedisInfoSummary();
  });

  app.get('/ops/keyspace', async (request, reply) => {
    const query = parseOrReply(reply, keyspaceQuerySchema, request.query);

    if (!query.success) {
      return query.reply;
    }

    return opsService.getKeyspaceSummary(query.data.prefix);
  });

  app.get('/ops/seed/status', async () => {
    return seedService.getStatus();
  });

  app.post('/ops/seed', async () => {
    return seedService.seed();
  });

  app.delete('/ops/seed', async () => {
    return seedService.clear();
  });
}
