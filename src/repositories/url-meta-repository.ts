import { getRedisClient } from '../redis/client.js';
import type { UrlMeta, UrlMetaWriteInput } from '../types/url.js';

export type UrlMetaRepository = {
  createMeta: (
    code: string,
    input: UrlMetaWriteInput,
    expiresInSeconds?: number | undefined,
  ) => Promise<void>;
  getMeta: (code: string) => Promise<UrlMeta | null>;
  getMetaFields: (code: string, fields: string[]) => Promise<Array<string | null>>;
  metaExists: (code: string) => Promise<boolean>;
  deleteMeta: (code: string) => Promise<boolean>;
  incrementClickCount: (code: string) => Promise<number>;
  touchUpdatedAt: (code: string, updatedAt: string) => Promise<void>;
  getMetaTtlSeconds: (code: string) => Promise<number>;
  updateIsPrivate: (code: string, isPrivate: boolean) => Promise<UrlMeta | null>;
};

export function buildUrlMetaKey(code: string, keyPrefix = ''): string {
  return `${keyPrefix}url:{${code}}:meta`;
}

export function parseHashMeta(fields: Record<string, string>): UrlMeta | null {
  const ownerId = fields.ownerId;
  const createdAt = fields.createdAt;
  const updatedAt = fields.updatedAt;
  const clickCountRaw = fields.clickCount;
  const isPrivateRaw = fields.isPrivate;

  if (
    ownerId === undefined ||
    createdAt === undefined ||
    updatedAt === undefined ||
    clickCountRaw === undefined ||
    isPrivateRaw === undefined
  ) {
    return null;
  }

  return {
    ownerId,
    createdAt,
    updatedAt,
    clickCount: Number.parseInt(clickCountRaw, 10),
    isPrivate: isPrivateRaw === 'true',
  };
}

export function createUrlMetaRepository(keyPrefix = ''): UrlMetaRepository {
  return {
    async createMeta(
      code: string,
      input: UrlMetaWriteInput,
      expiresInSeconds?: number,
    ): Promise<void> {
      const redis = getRedisClient();
      const key = buildUrlMetaKey(code, keyPrefix);
      const now = new Date().toISOString();

      await redis.hSet(key, {
        ownerId: input.ownerId,
        createdAt: now,
        updatedAt: now,
        clickCount: '0',
        isPrivate: input.isPrivate ? 'true' : 'false',
      });

      if (expiresInSeconds !== undefined) {
        await redis.expire(key, expiresInSeconds);
      }
    },

    async getMeta(code: string): Promise<UrlMeta | null> {
      const redis = getRedisClient();
      const key = buildUrlMetaKey(code, keyPrefix);
      const fields = await redis.hGetAll(key);

      if (Object.keys(fields).length === 0) {
        return null;
      }

      return parseHashMeta(fields);
    },

    async getMetaFields(code: string, fields: string[]): Promise<Array<string | null>> {
      const redis = getRedisClient();
      const key = buildUrlMetaKey(code, keyPrefix);
      return redis.hmGet(key, fields);
    },

    async metaExists(code: string): Promise<boolean> {
      const redis = getRedisClient();
      const key = buildUrlMetaKey(code, keyPrefix);
      const result = await redis.hExists(key, 'ownerId');
      return result === 1;
    },

    async deleteMeta(code: string): Promise<boolean> {
      const redis = getRedisClient();
      const key = buildUrlMetaKey(code, keyPrefix);
      const deletedCount = await redis.del(key);
      return deletedCount === 1;
    },

    async incrementClickCount(code: string): Promise<number> {
      const redis = getRedisClient();
      const key = buildUrlMetaKey(code, keyPrefix);
      return redis.hIncrBy(key, 'clickCount', 1);
    },

    async touchUpdatedAt(code: string, updatedAt: string): Promise<void> {
      const redis = getRedisClient();
      const key = buildUrlMetaKey(code, keyPrefix);
      await redis.hSet(key, 'updatedAt', updatedAt);
    },

    async getMetaTtlSeconds(code: string): Promise<number> {
      const redis = getRedisClient();
      const key = buildUrlMetaKey(code, keyPrefix);
      return redis.ttl(key);
    },

    async updateIsPrivate(code: string, isPrivate: boolean): Promise<UrlMeta | null> {
      const redis = getRedisClient();
      const key = buildUrlMetaKey(code, keyPrefix);

      const exists = await redis.hExists(key, 'ownerId');
      if (exists !== 1) {
        return null;
      }

      const ttlBeforeUpdate = await redis.ttl(key);
      const now = new Date().toISOString();

      await redis.hSet(key, {
        isPrivate: isPrivate ? 'true' : 'false',
        updatedAt: now,
      });

      if (ttlBeforeUpdate > 0) {
        await redis.expire(key, ttlBeforeUpdate);
      }

      return this.getMeta(code);
    },
  };
}
