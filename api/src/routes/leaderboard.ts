import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { LeaderboardService } from '../services/leaderboard-service.js';
import { parseOrReply, shortCodeParamsSchema } from '../utils/validation.js';

const topUrlsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

const byScoreQuerySchema = z.object({
  minScore: z.coerce.number().int().min(0),
});

export function registerLeaderboardRoutes(
  app: FastifyInstance,
  leaderboardService: LeaderboardService,
): void {
  app.get('/leaderboard/urls', async (request, reply) => {
    const query = parseOrReply(reply, topUrlsQuerySchema, request.query);

    if (!query.success) {
      return query.reply;
    }

    return leaderboardService.getTopUrls(query.data.limit);
  });

  app.get('/leaderboard/urls/by-score', async (request, reply) => {
    const query = parseOrReply(reply, byScoreQuerySchema, request.query);

    if (!query.success) {
      return query.reply;
    }

    return leaderboardService.getUrlsByMinScore(query.data.minScore);
  });

  app.get('/leaderboard/urls/:code/rank', async (request, reply) => {
    const params = parseOrReply(reply, shortCodeParamsSchema, request.params);

    if (!params.success) {
      return params.reply;
    }

    const result = await leaderboardService.getUrlRank(params.data.code);

    if (result === null) {
      return reply.status(404).send({
        error: 'not_found',
        message: 'URL not found on leaderboard',
      });
    }

    return result;
  });

  app.get('/leaderboard/urls/:code/score', async (request, reply) => {
    const params = parseOrReply(reply, shortCodeParamsSchema, request.params);

    if (!params.success) {
      return params.reply;
    }

    const result = await leaderboardService.getUrlScore(params.data.code);

    if (result === null) {
      return reply.status(404).send({
        error: 'not_found',
        message: 'URL not found on leaderboard',
      });
    }

    return result;
  });
}
