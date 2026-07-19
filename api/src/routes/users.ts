import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { UserService } from '../services/user-service.js';
import {
  combineFieldErrors,
  parseOrReply,
  replyInvalid,
  shortCodeSchema,
} from '../utils/validation.js';

const userIdSchema = z.string().min(1);

const setOperationSchema = z.enum(['intersection', 'union', 'difference']);

const listUrlsParamsSchema = z.object({ userId: userIdSchema });

const listUrlsQuerySchema = z.object({
  activeOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

const ownedParamsSchema = z.object({
  userId: userIdSchema,
  code: shortCodeSchema,
});

const compareParamsSchema = z.object({
  userId: userIdSchema,
  otherUserId: userIdSchema,
});

const compareQuerySchema = z.object({
  operation: setOperationSchema.default('intersection'),
});

export function registerUserRoutes(app: FastifyInstance, userService: UserService): void {
  app.get('/users/:userId/urls', async (request, reply) => {
    const params = parseOrReply(reply, listUrlsParamsSchema, request.params);

    if (!params.success) {
      return params.reply;
    }

    const query = parseOrReply(reply, listUrlsQuerySchema, request.query);

    if (!query.success) {
      return query.reply;
    }

    return userService.listUserUrls(params.data.userId, {
      activeOnly: query.data.activeOnly,
    });
  });

  app.get('/users/:userId/urls/:code/owned', async (request, reply) => {
    const params = parseOrReply(reply, ownedParamsSchema, request.params);

    if (!params.success) {
      return params.reply;
    }

    const owned = await userService.checkUserOwnership(params.data.userId, params.data.code);

    return {
      userId: params.data.userId,
      code: params.data.code,
      owned,
    };
  });

  app.get('/users/:userId/urls/compare/:otherUserId', async (request, reply) => {
    const parsedParams = compareParamsSchema.safeParse(request.params);
    const parsedQuery = compareQuerySchema.safeParse(request.query);

    if (!parsedParams.success || !parsedQuery.success) {
      return replyInvalid(reply, combineFieldErrors(parsedParams, parsedQuery));
    }

    return userService.compareUserUrlSets(
      parsedParams.data.userId,
      parsedParams.data.otherUserId,
      parsedQuery.data.operation,
    );
  });
}
