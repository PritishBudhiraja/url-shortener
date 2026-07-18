import type { UrlCacheRepository } from '../repositories/url-cache-repository.js';
import type { UrlRepository } from '../repositories/url-repository.js';
import type { UrlRecordCacheStatus } from '../types/cache.js';
import { createUrlExistenceChecker } from './ensure-url-exists.js';

export type CacheService = {
  getUrlRecordCacheStatus: (code: string) => Promise<UrlRecordCacheStatus | null>;
};

export type CacheServiceDependencies = {
  repository: UrlRepository;
  urlCacheRepository: UrlCacheRepository;
};

export function createCacheService(deps: CacheServiceDependencies): CacheService {
  const { repository, urlCacheRepository } = deps;

  const ensureUrlExists = createUrlExistenceChecker(repository);

  return {
    async getUrlRecordCacheStatus(code: string): Promise<UrlRecordCacheStatus | null> {
      if (!(await ensureUrlExists(code))) {
        return null;
      }

      return urlCacheRepository.getStatus(code);
    },
  };
}
