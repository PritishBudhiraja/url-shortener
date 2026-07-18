import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AnalyticsService } from '../services/analytics-service.js';
import { parseOrReply, shortCodeParamsSchema, shortCodeSchema } from '../utils/validation.js';

const dailyClicksQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

const geoNearbyQuerySchema = z.object({
  longitude: z.coerce.number().min(-180).max(180),
  latitude: z.coerce.number().min(-90).max(90),
  radiusKm: z.coerce.number().positive().max(20_000).default(100),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

const clicksQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  code: shortCodeSchema.optional(),
});

const consumeClicksBodySchema = z.object({
  consumer: z.string().min(1).max(64),
  count: z.number().int().min(1).max(100).default(10),
});

const ackClicksBodySchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(100),
});

export function registerAnalyticsRoutes(
  app: FastifyInstance,
  analyticsService: AnalyticsService,
): void {
  app.get('/analytics/daily-clicks', async (request, reply) => {
    const query = parseOrReply(reply, dailyClicksQuerySchema, request.query);

    if (!query.success) {
      return query.reply;
    }

    return analyticsService.getDailyClickBitmap(query.data.date);
  });

  app.get('/analytics/urls/:code/unique-visitors', async (request, reply) => {
    const params = parseOrReply(reply, shortCodeParamsSchema, request.params);

    if (!params.success) {
      return params.reply;
    }

    const result = await analyticsService.getUniqueVisitorEstimate(params.data.code);

    if (result === null) {
      return reply.status(404).send({
        error: 'not_found',
        message: 'Short URL not found or expired',
      });
    }

    return result;
  });

  app.get('/analytics/geo/nearby', async (request, reply) => {
    const query = parseOrReply(reply, geoNearbyQuerySchema, request.query);

    if (!query.success) {
      return query.reply;
    }

    return analyticsService.findNearbyUrls(
      query.data.longitude,
      query.data.latitude,
      query.data.radiusKm,
      query.data.limit,
    );
  });

  app.get('/analytics/clicks', async (request, reply) => {
    const query = parseOrReply(reply, clicksQuerySchema, request.query);

    if (!query.success) {
      return query.reply;
    }

    return analyticsService.listClickEvents(query.data.limit, query.data.code);
  });

  app.get('/analytics/clicks/count', async () => {
    return analyticsService.getClickStreamCount();
  });

  app.post('/analytics/clicks/consume', async (request, reply) => {
    const body = parseOrReply(reply, consumeClicksBodySchema, request.body);

    if (!body.success) {
      return body.reply;
    }

    return analyticsService.consumeClickEvents(body.data.consumer, body.data.count);
  });

  app.post('/analytics/clicks/ack', async (request, reply) => {
    const body = parseOrReply(reply, ackClicksBodySchema, request.body);

    if (!body.success) {
      return body.reply;
    }

    return analyticsService.acknowledgeClickEvents(body.data.ids);
  });
}
