import type { AppRedisClient } from './redis/client.js';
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

export type AppRepositories = {
  urlRepository: ReturnType<typeof createUrlRepository>;
  urlMetaRepository: ReturnType<typeof createUrlMetaRepository>;
  userUrlsRepository: ReturnType<typeof createUserUrlsRepository>;
  recentVisitsRepository: ReturnType<typeof createRecentVisitsRepository>;
  leaderboardRepository: ReturnType<typeof createLeaderboardRepository>;
  clickEventsRepository: ReturnType<typeof createClickEventsRepository>;
  notificationsRepository: ReturnType<typeof createNotificationsRepository>;
  rateLimitRepository: ReturnType<typeof createRateLimitRepository>;
  urlTransactionsRepository: ReturnType<typeof createUrlTransactionsRepository>;
  urlPipelineRepository: ReturnType<typeof createUrlPipelineRepository>;
  urlLuaRepository: ReturnType<typeof createUrlLuaRepository>;
  urlLockRepository: ReturnType<typeof createUrlLockRepository>;
  specializedAnalyticsRepository: ReturnType<typeof createSpecializedAnalyticsRepository>;
  urlCacheRepository: ReturnType<typeof createUrlCacheRepository>;
  opsRepository: ReturnType<typeof createOpsRepository>;
};

export type AppServices = {
  urlService: ReturnType<typeof createUrlService>;
  userService: ReturnType<typeof createUserService>;
  leaderboardService: ReturnType<typeof createLeaderboardService>;
  analyticsService: ReturnType<typeof createAnalyticsService>;
  notificationService: ReturnType<typeof createNotificationService>;
  rateLimitService: ReturnType<typeof createRateLimitService>;
  pipelineService: ReturnType<typeof createPipelineService>;
  luaService: ReturnType<typeof createLuaService>;
  cacheService: ReturnType<typeof createCacheService>;
  opsService: ReturnType<typeof createOpsService>;
  seedService: ReturnType<typeof createSeedService>;
};

export function createRepositories(
  keyPrefix: string,
  rateLimits?: RateLimitConfig,
): AppRepositories {
  return {
    urlRepository: createUrlRepository(keyPrefix),
    urlMetaRepository: createUrlMetaRepository(keyPrefix),
    userUrlsRepository: createUserUrlsRepository(keyPrefix),
    recentVisitsRepository: createRecentVisitsRepository(keyPrefix),
    leaderboardRepository: createLeaderboardRepository(keyPrefix),
    clickEventsRepository: createClickEventsRepository(keyPrefix),
    notificationsRepository: createNotificationsRepository(keyPrefix),
    rateLimitRepository: createRateLimitRepository(keyPrefix, rateLimits),
    urlTransactionsRepository: createUrlTransactionsRepository(keyPrefix),
    urlPipelineRepository: createUrlPipelineRepository(keyPrefix),
    urlLuaRepository: createUrlLuaRepository(keyPrefix),
    urlLockRepository: createUrlLockRepository(keyPrefix),
    specializedAnalyticsRepository: createSpecializedAnalyticsRepository(keyPrefix),
    urlCacheRepository: createUrlCacheRepository(keyPrefix),
    opsRepository: createOpsRepository(keyPrefix),
  };
}

export function createServices(
  repositories: AppRepositories,
  getRedis: () => AppRedisClient,
  keyPrefix: string,
): AppServices {
  const urlService = createUrlService({
    repository: repositories.urlRepository,
    metaRepository: repositories.urlMetaRepository,
    recentVisitsRepository: repositories.recentVisitsRepository,
    urlTransactionsRepository: repositories.urlTransactionsRepository,
    urlPipelineRepository: repositories.urlPipelineRepository,
    urlLuaRepository: repositories.urlLuaRepository,
    urlLockRepository: repositories.urlLockRepository,
    specializedAnalyticsRepository: repositories.specializedAnalyticsRepository,
    urlCacheRepository: repositories.urlCacheRepository,
  });

  return {
    urlService,
    userService: createUserService({
      userUrlsRepository: repositories.userUrlsRepository,
      urlPipelineRepository: repositories.urlPipelineRepository,
    }),
    leaderboardService: createLeaderboardService({
      leaderboardRepository: repositories.leaderboardRepository,
      urlPipelineRepository: repositories.urlPipelineRepository,
    }),
    analyticsService: createAnalyticsService({
      repository: repositories.urlRepository,
      clickEventsRepository: repositories.clickEventsRepository,
      specializedAnalyticsRepository: repositories.specializedAnalyticsRepository,
    }),
    notificationService: createNotificationService({
      notificationsRepository: repositories.notificationsRepository,
    }),
    rateLimitService: createRateLimitService({
      rateLimitRepository: repositories.rateLimitRepository,
    }),
    pipelineService: createPipelineService({
      urlPipelineRepository: repositories.urlPipelineRepository,
    }),
    luaService: createLuaService({ urlLuaRepository: repositories.urlLuaRepository }),
    cacheService: createCacheService({
      repository: repositories.urlRepository,
      urlCacheRepository: repositories.urlCacheRepository,
    }),
    opsService: createOpsService({ opsRepository: repositories.opsRepository }),
    seedService: createSeedService({
      urlService,
      getRedis,
      keyPrefix,
    }),
  };
}
