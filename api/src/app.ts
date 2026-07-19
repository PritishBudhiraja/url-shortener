/**
 * Fastify app wiring — repositories, services, routes.
 * Build process & phase notes: docs/BUILD_JOURNAL.md
 */
import cors from '@fastify/cors';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { createRepositories, createServices } from './app-factories.js';
import type { Env } from './config/env.js';
import { registerSwagger } from './plugins/swagger.js';
import { getRedisClient, pingRedis } from './redis/client.js';
import { registerAnalyticsRoutes } from './routes/analytics.js';
import { registerCacheRoutes } from './routes/cache.js';
import { registerLeaderboardRoutes } from './routes/leaderboard.js';
import { registerLuaRoutes } from './routes/lua.js';
import { registerNotificationRoutes } from './routes/notifications.js';
import { registerOpsRoutes } from './routes/ops.js';
import { registerPipelineRoutes } from './routes/pipeline.js';
import { registerRateLimitRoutes } from './routes/rate-limit.js';
import { registerUrlRoutes } from './routes/urls.js';
import { registerUserRoutes } from './routes/users.js';
import type { RateLimitConfig } from './types/rate-limit.js';
import { isAppError } from './utils/app-error.js';

export type BuildAppOptions = {
  env: Env;
  keyPrefix?: string | undefined;
  rateLimits?: RateLimitConfig | undefined;
};

export async function buildApp({
  env,
  keyPrefix = '',
  rateLimits,
}: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
    },
    genReqId: () => crypto.randomUUID(),
  });

  const corsOrigin = env.CORS_ORIGIN ?? true;
  await app.register(cors, { origin: corsOrigin });

  if (env.NODE_ENV !== 'test') {
    await registerSwagger(app);
  }

  app.setErrorHandler((error: FastifyError, request, reply) => {
    request.log.error({ err: error }, 'Unhandled request error');

    if (isAppError(error)) {
      return reply.status(error.statusCode).send({
        error: error.errorCode,
        message: error.message,
      });
    }

    const statusCode = error.statusCode ?? 500;

    if (statusCode >= 500) {
      return reply.status(500).send({
        error: 'internal_error',
        message: 'An unexpected error occurred',
      });
    }

    return reply.status(statusCode).send({
      error: 'request_error',
      message: error.message,
    });
  });

  app.setNotFoundHandler((_request, reply) => {
    return reply.status(404).send({
      error: 'not_found',
      message: 'Route not found',
    });
  });

  app.get('/health', async (_request, reply) => {
    try {
      const pong = await pingRedis();

      if (pong !== 'PONG') {
        throw new Error(`Unexpected PING response: ${pong}`);
      }

      return {
        status: 'ok',
        redis: 'connected',
      };
    } catch (error) {
      app.log.error({ err: error }, 'Health check failed');

      return reply.status(503).send({
        status: 'degraded',
        redis: 'disconnected',
      });
    }
  });

  const repositories = createRepositories(keyPrefix, rateLimits);
  const services = createServices(repositories, getRedisClient, keyPrefix);

  registerUrlRoutes(app, services.urlService, services.rateLimitService);
  registerUserRoutes(app, services.userService);
  registerLeaderboardRoutes(app, services.leaderboardService);
  registerAnalyticsRoutes(app, services.analyticsService);
  registerNotificationRoutes(
    app,
    services.notificationService,
    repositories.notificationsRepository,
  );
  registerRateLimitRoutes(app, services.rateLimitService);
  registerPipelineRoutes(app, services.pipelineService);
  registerLuaRoutes(app, services.luaService);
  registerCacheRoutes(app, services.cacheService);
  registerOpsRoutes(app, services.opsService, services.seedService);

  return app;
}
