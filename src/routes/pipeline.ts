import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { PipelineService } from '../services/pipeline-service.js';
import { parseOrReply, shortCodeSchema } from '../utils/validation.js';

const batchExistsBodySchema = z.object({
  codes: z.array(shortCodeSchema).max(100),
});

export function registerPipelineRoutes(
  app: FastifyInstance,
  pipelineService: PipelineService,
): void {
  app.post('/pipeline/batch-exists', async (request, reply) => {
    const body = parseOrReply(reply, batchExistsBodySchema, request.body);

    if (!body.success) {
      return body.reply;
    }

    const result = await pipelineService.batchUrlExists(body.data.codes);

    return {
      ...result,
      roundTrips: 1,
    };
  });
}
