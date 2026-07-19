import type { RecentVisitsRepository } from '../repositories/recent-visits-repository.js';
import type { SpecializedAnalyticsRepository } from '../repositories/specialized-analytics-repository.js';
import type { UrlCacheRepository } from '../repositories/url-cache-repository.js';
import type { UrlLockRepository } from '../repositories/url-lock-repository.js';
import type { UrlLuaRepository } from '../repositories/url-lua-repository.js';
import type { UrlMetaRepository } from '../repositories/url-meta-repository.js';
import type { UrlPipelineRepository } from '../repositories/url-pipeline-repository.js';
import type { UrlRepository } from '../repositories/url-repository.js';
import type { UrlTransactionsRepository } from '../repositories/url-transactions-repository.js';
import type { DeleteUrlResult, UpdateUrlMetaResult, UrlLockStatus } from '../types/lock.js';
import type { UrlCounterConsistency } from '../types/transaction.js';
import type {
  CreateUrlInput,
  CreateUrlResult,
  UpdateUrlMetaInput,
  UrlRecord,
} from '../types/url.js';
import type { RecentVisitsResult, VisitContext } from '../types/visit.js';
import { appErrors } from '../utils/app-error.js';
import { hashIpAddress } from '../utils/ip-hash.js';
import { generateShortCode } from '../utils/short-code.js';
import { createUrlExistenceChecker } from './ensure-url-exists.js';

const MAX_CODE_GENERATION_ATTEMPTS = 8;
const DEFAULT_OWNER_ID = 'anonymous';

export type UrlService = {
  createUrl: (input: CreateUrlInput) => Promise<CreateUrlResult>;
  resolveUrl: (code: string, visitContext?: VisitContext | undefined) => Promise<string | null>;
  deleteUrl: (code: string) => Promise<DeleteUrlResult>;
  getUrlRecord: (code: string) => Promise<UrlRecord | null>;
  getRecentVisits: (code: string, limit?: number | undefined) => Promise<RecentVisitsResult | null>;
  updateUrlMeta: (code: string, input: UpdateUrlMetaInput) => Promise<UpdateUrlMetaResult>;
  getCounterConsistency: (code: string) => Promise<UrlCounterConsistency | null>;
  getUrlLockStatus: (code: string) => Promise<UrlLockStatus | null>;
};

export type UrlServiceDependencies = {
  repository: UrlRepository;
  metaRepository: UrlMetaRepository;
  recentVisitsRepository: RecentVisitsRepository;
  urlTransactionsRepository: UrlTransactionsRepository;
  urlPipelineRepository: UrlPipelineRepository;
  urlLuaRepository: UrlLuaRepository;
  urlLockRepository: UrlLockRepository;
  specializedAnalyticsRepository: SpecializedAnalyticsRepository;
  urlCacheRepository: UrlCacheRepository;
};

export function createUrlService(deps: UrlServiceDependencies): UrlService {
  const {
    repository,
    metaRepository,
    recentVisitsRepository,
    urlTransactionsRepository,
    urlPipelineRepository,
    urlLuaRepository,
    urlLockRepository,
    specializedAnalyticsRepository,
    urlCacheRepository,
  } = deps;

  const ensureUrlExists = createUrlExistenceChecker(repository);

  return {
    async createUrl(input: CreateUrlInput): Promise<CreateUrlResult> {
      const ownerId = input.ownerId ?? DEFAULT_OWNER_ID;
      const isPrivate = input.isPrivate ?? false;

      for (let attempt = 0; attempt < MAX_CODE_GENERATION_ATTEMPTS; attempt += 1) {
        const code = generateShortCode();
        const createdAt = new Date().toISOString();
        const atomicResult = await urlLuaRepository.createUrlAtomic({
          code,
          originalUrl: input.url,
          ownerId,
          isPrivate,
          createdAt,
          expiresInSeconds: input.expiresInSeconds,
        });

        if (!atomicResult.created || atomicResult.createdAt === undefined) {
          continue;
        }

        const meta = {
          ownerId,
          createdAt: atomicResult.createdAt,
          updatedAt: atomicResult.createdAt,
          clickCount: 0,
          isPrivate,
        };

        const result: CreateUrlResult = {
          code,
          originalUrl: input.url,
          meta,
        };

        if (input.expiresInSeconds !== undefined) {
          result.expiresInSeconds = input.expiresInSeconds;
        }

        if (input.latitude !== undefined && input.longitude !== undefined) {
          await specializedAnalyticsRepository.recordUrlOrigin(
            code,
            input.longitude,
            input.latitude,
          );
        }

        return result;
      }

      throw appErrors.serviceUnavailable('Failed to generate a unique short code');
    },

    async resolveUrl(code: string, visitContext?: VisitContext): Promise<string | null> {
      const lookup = await urlPipelineRepository.fetchUrlLookup(code);

      if (lookup.originalUrl === null) {
        return null;
      }

      const timestamp = new Date().toISOString();

      const { metaClickCount: clickCount } =
        await urlTransactionsRepository.incrementClickCountersAtomically(code, timestamp);

      const ownerId = lookup.meta?.ownerId ?? DEFAULT_OWNER_ID;

      const notificationPayload = {
        type: 'click' as const,
        code,
        ownerId,
        clickCount,
        timestamp,
        ipHash: '',
        userAgent: '',
        referrer: '',
      };

      if (visitContext !== undefined) {
        const visitRecord = {
          timestamp,
          ipHash: hashIpAddress(visitContext.ipAddress),
          userAgent: visitContext.userAgent,
          referrer: visitContext.referrer,
        };

        await Promise.all([
          urlPipelineRepository.recordRedirectSideEffects(
            code,
            ownerId,
            {
              ...notificationPayload,
              ...visitRecord,
            },
            {
              record: visitRecord,
              urlTtlSeconds: lookup.ttlSeconds > 0 ? lookup.ttlSeconds : undefined,
            },
          ),
          specializedAnalyticsRepository.recordRedirectVisit(code, visitRecord.ipHash),
        ]);
      } else {
        await urlPipelineRepository.recordRedirectSideEffects(code, ownerId, notificationPayload);
      }

      return lookup.originalUrl;
    },

    async deleteUrl(code: string): Promise<DeleteUrlResult> {
      const lock = await urlLockRepository.tryAcquire(code);

      if (!lock.acquired) {
        return 'locked';
      }

      try {
        const result = await urlTransactionsRepository.deleteUrlAtomically(code);

        if (result.deleted) {
          await urlCacheRepository.invalidate(code);
          await specializedAnalyticsRepository.removeUrlOrigin(code);
          return 'deleted';
        }

        return 'not_found';
      } finally {
        await urlLockRepository.release(code, lock.token);
      }
    },

    async getUrlRecord(code: string): Promise<UrlRecord | null> {
      const cached = await urlCacheRepository.get(code);

      if (cached !== null) {
        return cached;
      }

      const lookup = await urlPipelineRepository.fetchUrlLookup(code);

      if (lookup.originalUrl === null || lookup.meta === null) {
        return null;
      }

      const record: UrlRecord = {
        code,
        originalUrl: lookup.originalUrl,
        ttlSeconds: lookup.ttlSeconds,
        meta: lookup.meta,
      };

      await urlCacheRepository.set(record);

      return record;
    },

    async getRecentVisits(code: string, limit?: number): Promise<RecentVisitsResult | null> {
      if (!(await ensureUrlExists(code))) {
        return null;
      }

      const [visits, count] = await Promise.all([
        recentVisitsRepository.listRecentVisits(code, limit),
        recentVisitsRepository.countVisits(code),
      ]);

      return { code, visits, count };
    },

    async updateUrlMeta(code: string, input: UpdateUrlMetaInput): Promise<UpdateUrlMetaResult> {
      const lock = await urlLockRepository.tryAcquire(code);

      if (!lock.acquired) {
        return { status: 'locked' };
      }

      try {
        const originalUrl = await repository.getOriginalUrl(code);

        if (originalUrl === null) {
          return { status: 'not_found' };
        }

        const updatedMeta = await metaRepository.updateIsPrivate(code, input.isPrivate);

        if (updatedMeta === null) {
          return { status: 'not_found' };
        }

        const ttlSeconds = await repository.getTtlSeconds(code);

        const record: UrlRecord = {
          code,
          originalUrl,
          ttlSeconds,
          meta: updatedMeta,
        };

        await urlCacheRepository.invalidate(code);

        return {
          status: 'ok',
          record,
        };
      } finally {
        await urlLockRepository.release(code, lock.token);
      }
    },

    async getCounterConsistency(code: string): Promise<UrlCounterConsistency | null> {
      if (!(await ensureUrlExists(code))) {
        return null;
      }

      return urlTransactionsRepository.getCounterConsistency(code);
    },

    async getUrlLockStatus(code: string): Promise<UrlLockStatus | null> {
      if (!(await ensureUrlExists(code))) {
        return null;
      }

      return urlLockRepository.getStatus(code);
    },
  };
}
