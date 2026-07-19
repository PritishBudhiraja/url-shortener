import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { createRedisSubscriber, disconnectRedisSubscriber } from '../redis/subscriber-client.js';
import type { NotificationsRepository } from '../repositories/notifications-repository.js';
import type { NotificationService } from '../services/notification-service.js';
import type { NotificationScope } from '../types/notification.js';
import { parseOrReply, replyInvalidMessage, shortCodeSchema } from '../utils/validation.js';

const subscriberQuerySchema = z.object({
  scope: z.enum(['global', 'url', 'user']),
  code: shortCodeSchema.optional(),
  userId: z.string().min(1).optional(),
});

type SubscriberQuery = z.infer<typeof subscriberQuerySchema>;

function resolveScopeId(
  scope: NotificationScope,
  code: string | undefined,
  userId: string | undefined,
): string | undefined {
  if (scope === 'global') {
    return undefined;
  }

  if (scope === 'url') {
    return code;
  }

  return userId;
}

/**
 * Enforces the scope-dependent requirement that `url` scope needs a code and
 * `user` scope needs a userId. Returns the reply on failure, otherwise null.
 */
function checkScopeRequirements(reply: FastifyReply, query: SubscriberQuery): FastifyReply | null {
  if (query.scope === 'url' && query.code === undefined) {
    return replyInvalidMessage(reply, 'code is required when scope is url');
  }

  if (query.scope === 'user' && query.userId === undefined) {
    return replyInvalidMessage(reply, 'userId is required when scope is user');
  }

  return null;
}

export function registerNotificationRoutes(
  app: FastifyInstance,
  notificationService: NotificationService,
  notificationsRepository: NotificationsRepository,
): void {
  app.get('/notifications/subscribers', async (request, reply) => {
    const query = parseOrReply(reply, subscriberQuerySchema, request.query);

    if (!query.success) {
      return query.reply;
    }

    const scopeError = checkScopeRequirements(reply, query.data);

    if (scopeError !== null) {
      return scopeError;
    }

    const { scope, code, userId } = query.data;

    return notificationService.getNotificationSubscriberCount(scope, code, userId);
  });

  app.get('/notifications/live', async (request, reply) => {
    const query = parseOrReply(reply, subscriberQuerySchema, request.query);

    if (!query.success) {
      return query.reply;
    }

    const scopeError = checkScopeRequirements(reply, query.data);

    if (scopeError !== null) {
      return scopeError;
    }

    const { scope, code, userId } = query.data;

    let channel: string;

    try {
      channel = notificationsRepository.resolveChannel(scope, resolveScopeId(scope, code, userId));
    } catch (error) {
      return replyInvalidMessage(
        reply,
        error instanceof Error ? error.message : 'Invalid channel scope',
      );
    }

    const subscriber = await createRedisSubscriber();

    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    reply.raw.write(`event: connected\ndata: ${JSON.stringify({ channel, scope })}\n\n`);

    await subscriber.subscribe(channel, (message) => {
      reply.raw.write(`event: click\ndata: ${message}\n\n`);
    });

    request.raw.on('close', () => {
      void (async () => {
        try {
          await subscriber.unsubscribe(channel);
        } finally {
          await disconnectRedisSubscriber(subscriber);
        }
      })();
    });
  });
}
