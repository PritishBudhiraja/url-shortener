import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { RateLimitService } from '../services/rate-limit-service.js';
import type { UrlService } from '../services/url-service.js';
import type { VisitContext } from '../types/visit.js';
import { extractClientIp } from '../utils/client-ip.js';
import { createRateLimitPreHandler } from '../utils/rate-limit-hook.js';
import {
  combineFieldErrors,
  parseOrReply,
  replyInvalid,
  shortCodeParamsSchema,
} from '../utils/validation.js';

function buildVisitContext(request: FastifyRequest): VisitContext {
  const ipAddress = extractClientIp(request);

  return {
    ipAddress,
    userAgent:
      typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : '',
    referrer: typeof request.headers.referer === 'string' ? request.headers.referer : '',
  };
}

const createUrlBodySchema = z
  .object({
    url: z.string().url({ message: 'url must be a valid URL' }),
    expiresInSeconds: z.number().int().positive().optional(),
    ownerId: z.string().min(1).optional(),
    isPrivate: z.boolean().optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  })
  .refine(
    (value) =>
      (value.latitude === undefined && value.longitude === undefined) ||
      (value.latitude !== undefined && value.longitude !== undefined),
    { message: 'latitude and longitude must be provided together' },
  );

const updateUrlMetaBodySchema = z.object({
  isPrivate: z.boolean(),
});

const visitsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export function registerUrlRoutes(
  app: FastifyInstance,
  urlService: UrlService,
  rateLimitService: RateLimitService,
): void {
  app.post(
    '/urls',
    { preHandler: createRateLimitPreHandler(rateLimitService, 'create') },
    async (request, reply) => {
      const body = parseOrReply(reply, createUrlBodySchema, request.body);

      if (!body.success) {
        return body.reply;
      }

      const result = await urlService.createUrl(body.data);

      return reply.status(201).send(result);
    },
  );

  app.get('/urls/:code', async (request, reply) => {
    const params = parseOrReply(reply, shortCodeParamsSchema, request.params);

    if (!params.success) {
      return params.reply;
    }

    const record = await urlService.getUrlRecord(params.data.code);

    if (record === null) {
      return reply.status(404).send({
        error: 'not_found',
        message: 'Short URL not found or expired',
      });
    }

    return record;
  });

  app.get('/urls/:code/counters', async (request, reply) => {
    const params = parseOrReply(reply, shortCodeParamsSchema, request.params);

    if (!params.success) {
      return params.reply;
    }

    const result = await urlService.getCounterConsistency(params.data.code);

    if (result === null) {
      return reply.status(404).send({
        error: 'not_found',
        message: 'Short URL not found or expired',
      });
    }

    return result;
  });

  app.get('/urls/:code/visits', async (request, reply) => {
    const parsedParams = shortCodeParamsSchema.safeParse(request.params);
    const parsedQuery = visitsQuerySchema.safeParse(request.query);

    if (!parsedParams.success || !parsedQuery.success) {
      return replyInvalid(reply, combineFieldErrors(parsedParams, parsedQuery));
    }

    const result = await urlService.getRecentVisits(parsedParams.data.code, parsedQuery.data.limit);

    if (result === null) {
      return reply.status(404).send({
        error: 'not_found',
        message: 'Short URL not found or expired',
      });
    }

    return result;
  });

  app.get('/urls/:code/lock', async (request, reply) => {
    const params = parseOrReply(reply, shortCodeParamsSchema, request.params);

    if (!params.success) {
      return params.reply;
    }

    const status = await urlService.getUrlLockStatus(params.data.code);

    if (status === null) {
      return reply.status(404).send({
        error: 'not_found',
        message: 'Short URL not found or expired',
      });
    }

    return status;
  });

  app.patch('/urls/:code/meta', async (request, reply) => {
    const parsedParams = shortCodeParamsSchema.safeParse(request.params);
    const parsedBody = updateUrlMetaBodySchema.safeParse(request.body);

    if (!parsedParams.success || !parsedBody.success) {
      return replyInvalid(reply, combineFieldErrors(parsedParams, parsedBody));
    }

    const result = await urlService.updateUrlMeta(parsedParams.data.code, parsedBody.data);

    if (result.status === 'locked') {
      return reply.status(409).send({
        error: 'resource_locked',
        message: 'URL is locked by another operation; retry shortly',
        code: parsedParams.data.code,
      });
    }

    if (result.status === 'not_found') {
      return reply.status(404).send({
        error: 'not_found',
        message: 'Short URL not found or expired',
      });
    }

    return result.record;
  });

  app.delete('/urls/:code', async (request, reply) => {
    const params = parseOrReply(reply, shortCodeParamsSchema, request.params);

    if (!params.success) {
      return params.reply;
    }

    const deleteResult = await urlService.deleteUrl(params.data.code);

    if (deleteResult === 'locked') {
      return reply.status(409).send({
        error: 'resource_locked',
        message: 'URL is locked by another operation; retry shortly',
        code: params.data.code,
      });
    }

    if (deleteResult === 'not_found') {
      return reply.status(404).send({
        error: 'not_found',
        message: 'Short URL not found',
      });
    }

    return reply.status(204).send();
  });

  app.get(
    '/:code',
    { preHandler: createRateLimitPreHandler(rateLimitService, 'redirect') },
    async (request, reply) => {
      const parsedParams = shortCodeParamsSchema.safeParse(request.params);

      if (!parsedParams.success) {
        return reply.status(404).send({
          error: 'not_found',
          message: 'Short URL not found',
        });
      }

      const originalUrl = await urlService.resolveUrl(
        parsedParams.data.code,
        buildVisitContext(request),
      );

      if (originalUrl === null) {
        return reply.status(404).send({
          error: 'not_found',
          message: 'Short URL not found or expired',
        });
      }

      return reply.redirect(originalUrl);
    },
  );
}
