import { getRedisClient } from '../redis/client.js';
import type { CreateUrlAtomicScriptReply } from '../redis/lua/create-url-atomic.js';
import { createUrlAtomicScript } from '../redis/lua/create-url-atomic.js';
import { rateLimitConsumeScript } from '../redis/lua/rate-limit-consume.js';
import { releaseLockScript } from '../redis/lua/release-lock.js';
import { buildLeaderboardKey } from './leaderboard-repository.js';
import { buildUrlMetaKey } from './url-meta-repository.js';
import { buildUrlKey } from './url-repository.js';
import { buildUserUrlsKey } from './user-urls-repository.js';

export type CreateUrlAtomicInput = {
  code: string;
  originalUrl: string;
  ownerId: string;
  isPrivate: boolean;
  createdAt: string;
  expiresInSeconds?: number | undefined;
};

export type UrlLuaRepository = {
  createUrlAtomic: (input: CreateUrlAtomicInput) => Promise<CreateUrlAtomicScriptReply>;
  consumeRateLimit: (key: string, windowSeconds: number) => Promise<number>;
  listRegisteredScripts: () => Promise<Array<{ name: string; sha1: string }>>;
};

export function createUrlLuaRepository(keyPrefix = ''): UrlLuaRepository {
  const leaderboardKey = buildLeaderboardKey(keyPrefix);

  return {
    async createUrlAtomic(input: CreateUrlAtomicInput): Promise<CreateUrlAtomicScriptReply> {
      const redis = getRedisClient();
      const urlKey = buildUrlKey(input.code, keyPrefix);
      const metaKey = buildUrlMetaKey(input.code, keyPrefix);
      const userUrlsKey = buildUserUrlsKey(input.ownerId, keyPrefix);
      const expiresInSeconds = input.expiresInSeconds ?? 0;

      return redis.createUrlAtomic(
        urlKey,
        metaKey,
        userUrlsKey,
        leaderboardKey,
        input.originalUrl,
        input.ownerId,
        input.isPrivate ? 'true' : 'false',
        input.createdAt,
        expiresInSeconds,
        input.code,
      );
    },

    async consumeRateLimit(key: string, windowSeconds: number): Promise<number> {
      const redis = getRedisClient();
      return redis.rateLimitConsume(key, windowSeconds);
    },

    async listRegisteredScripts(): Promise<Array<{ name: string; sha1: string }>> {
      return [
        { name: 'rateLimitConsume', sha1: rateLimitConsumeScript.SHA1 },
        { name: 'createUrlAtomic', sha1: createUrlAtomicScript.SHA1 },
        { name: 'releaseLock', sha1: releaseLockScript.SHA1 },
      ];
    },
  };
}
