import { createUrlSchema } from '@url-shortener/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { RateLimitService } from '../services/rate-limit-service.js';
import type { UrlService } from '../services/url-service.js';
import type { VisitContext } from '../types/visit.js';
import { extractClientIp } from '../utils/client-ip.js';
import { createRateLimitPreHandler } from '../utils/rate-limit-hook.js';
import {
  parseOrReply,
  parseTwoOrReply,
  replyNotFound,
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

const createUrlBodySchema = createUrlSchema;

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
      return replyNotFound(reply);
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
      return replyNotFound(reply);
    }

    return result;
  });

  app.get('/urls/:code/visits', async (request, reply) => {
    const parsed = parseTwoOrReply(
      reply,
      { schema: shortCodeParamsSchema, input: request.params },
      { schema: visitsQuerySchema, input: request.query },
    );

    if (!parsed.success) {
      return parsed.reply;
    }

    const [params, query] = parsed.data;
    const result = await urlService.getRecentVisits(params.code, query.limit);

    if (result === null) {
      return replyNotFound(reply);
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
      return replyNotFound(reply);
    }

    return status;
  });

  app.patch('/urls/:code/meta', async (request, reply) => {
    const parsed = parseTwoOrReply(
      reply,
      { schema: shortCodeParamsSchema, input: request.params },
      { schema: updateUrlMetaBodySchema, input: request.body },
    );

    if (!parsed.success) {
      return parsed.reply;
    }

    const [params, body] = parsed.data;
    const result = await urlService.updateUrlMeta(params.code, body);

    if (result.status === 'locked') {
      return reply.status(409).send({
        error: 'resource_locked',
        message: 'URL is locked by another operation; retry shortly',
        code: params.code,
      });
    }

    if (result.status === 'not_found') {
      return replyNotFound(reply);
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
      return replyNotFound(reply, 'Short URL not found');
    }

    return reply.status(204).send();
  });

  app.get(
    '/:code',
    { preHandler: createRateLimitPreHandler(rateLimitService, 'redirect') },
    async (request, reply) => {
      const params = parseOrReply(reply, shortCodeParamsSchema, request.params);

      if (!params.success) {
        return params.reply;
      }

      const originalUrl = await urlService.resolveUrl(params.data.code, buildVisitContext(request));

      if (originalUrl === null) {
        return replyNotFound(reply);
      }

      return reply.redirect(originalUrl);
    },
  );
}
