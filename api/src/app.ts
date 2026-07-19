/**
 * Fastify app wiring — repositories, services, routes.
 * Build process & phase notes: docs/BUILD_JOURNAL.md
 */
import cors from '@fastify/cors';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import type { Env } from './config/env.js';
import { registerSwagger } from './plugins/swagger.js';
import { pingRedis, getRedisClient } from './redis/client.js';
import { createClickEventsRepository } from './repositories/click-events-repository.js';
import { createLeaderboardRepository } from './repositories/leaderboard-repository.js';
import { createNotificationsRepository } from './repositories/notifications-repository.js';
import { createOpsRepository } from './repositories/ops-repository.js';
import { createRateLimitRepository } from './repositories/rate-limit-repository.js';
import { createRecentVisitsRepository } from './repositories/recent-visits-repository.js';
import { createSpecializedAnalyticsRepository } from './repositories/specialized-analytics-repository.js';
import { createUrlCacheRepository } from './repositories/url-cache-repository.js';
import { createUrlLockRepository } from './repositories/url-lock-repository.js';
import { createUrlLuaRepository } from './repositories/url-lua-repository.js';
import { createUrlMetaRepository } from './repositories/url-meta-repository.js';
import { createUrlPipelineRepository } from './repositories/url-pipeline-repository.js';
import { createUrlRepository } from './repositories/url-repository.js';
import { createUrlTransactionsRepository } from './repositories/url-transactions-repository.js';
import { createUserUrlsRepository } from './repositories/user-urls-repository.js';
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
import { createAnalyticsService } from './services/analytics-service.js';
import { createCacheService } from './services/cache-service.js';
import { createLeaderboardService } from './services/leaderboard-service.js';
import { createLuaService } from './services/lua-service.js';
import { createNotificationService } from './services/notification-service.js';
import { createOpsService } from './services/ops-service.js';
import { createPipelineService } from './services/pipeline-service.js';
import { createRateLimitService } from './services/rate-limit-service.js';
import { createSeedService } from './services/seed-service.js';
import { createUrlService } from './services/url-service.js';
import { createUserService } from './services/user-service.js';
import type { RateLimitConfig } from './types/rate-limit.js';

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
  });

  await app.register(cors, { origin: true });

  if (env.NODE_ENV !== 'test') {
    await registerSwagger(app);
  }

  app.setErrorHandler((error: FastifyError, request, reply) => {
    request.log.error({ err: error }, 'Unhandled request error');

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

  const urlRepository = createUrlRepository(keyPrefix);
  const urlMetaRepository = createUrlMetaRepository(keyPrefix);
  const userUrlsRepository = createUserUrlsRepository(keyPrefix);
  const recentVisitsRepository = createRecentVisitsRepository(keyPrefix);
  const leaderboardRepository = createLeaderboardRepository(keyPrefix);
  const clickEventsRepository = createClickEventsRepository(keyPrefix);
  const notificationsRepository = createNotificationsRepository(keyPrefix);
  const rateLimitRepository = createRateLimitRepository(keyPrefix, rateLimits);
  const urlTransactionsRepository = createUrlTransactionsRepository(keyPrefix);
  const urlPipelineRepository = createUrlPipelineRepository(keyPrefix);
  const urlLuaRepository = createUrlLuaRepository(keyPrefix);
  const urlLockRepository = createUrlLockRepository(keyPrefix);
  const specializedAnalyticsRepository = createSpecializedAnalyticsRepository(keyPrefix);
  const urlCacheRepository = createUrlCacheRepository(keyPrefix);
  const opsRepository = createOpsRepository(keyPrefix);
  const urlService = createUrlService({
    repository: urlRepository,
    metaRepository: urlMetaRepository,
    recentVisitsRepository,
    urlTransactionsRepository,
    urlPipelineRepository,
    urlLuaRepository,
    urlLockRepository,
    specializedAnalyticsRepository,
    urlCacheRepository,
  });
  const userService = createUserService({ userUrlsRepository, urlPipelineRepository });
  const leaderboardService = createLeaderboardService({
    leaderboardRepository,
    urlPipelineRepository,
  });
  const analyticsService = createAnalyticsService({
    repository: urlRepository,
    clickEventsRepository,
    specializedAnalyticsRepository,
  });
  const notificationService = createNotificationService({ notificationsRepository });
  const rateLimitService = createRateLimitService({ rateLimitRepository });
  const pipelineService = createPipelineService({ urlPipelineRepository });
  const luaService = createLuaService({ urlLuaRepository });
  const cacheService = createCacheService({ repository: urlRepository, urlCacheRepository });
  const opsService = createOpsService({ opsRepository });
  const seedService = createSeedService({
    urlService,
    getRedis: getRedisClient,
    keyPrefix,
  });

  registerUrlRoutes(app, urlService, rateLimitService);
  registerUserRoutes(app, userService);
  registerLeaderboardRoutes(app, leaderboardService);
  registerAnalyticsRoutes(app, analyticsService);
  registerNotificationRoutes(app, notificationService, notificationsRepository);
  registerRateLimitRoutes(app, rateLimitService);
  registerPipelineRoutes(app, pipelineService);
  registerLuaRoutes(app, luaService);
  registerCacheRoutes(app, cacheService);
  registerOpsRoutes(app, opsService, seedService);

  return app;
}
