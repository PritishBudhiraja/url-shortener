import { getRedisClient } from '../redis/client.js';
import type { UserUrlSetOperation } from '../types/user.js';

export type UserUrlsRepository = {
  addUrl: (userId: string, code: string) => Promise<boolean>;
  removeUrl: (userId: string, code: string) => Promise<boolean>;
  listUrls: (userId: string) => Promise<string[]>;
  isMember: (userId: string, code: string) => Promise<boolean>;
  countUrls: (userId: string) => Promise<number>;
  compareUsers: (
    userId: string,
    otherUserId: string,
    operation: UserUrlSetOperation,
  ) => Promise<string[]>;
};

export function buildUserUrlsKey(userId: string, keyPrefix = ''): string {
  return `${keyPrefix}user:{${userId}}:urls`;
}

export function createUserUrlsRepository(keyPrefix = ''): UserUrlsRepository {
  return {
    async addUrl(userId: string, code: string): Promise<boolean> {
      const redis = getRedisClient();
      const key = buildUserUrlsKey(userId, keyPrefix);
      const addedCount = await redis.sAdd(key, code);
      return addedCount === 1;
    },

    async removeUrl(userId: string, code: string): Promise<boolean> {
      const redis = getRedisClient();
      const key = buildUserUrlsKey(userId, keyPrefix);
      const removedCount = await redis.sRem(key, code);
      return removedCount === 1;
    },

    async listUrls(userId: string): Promise<string[]> {
      const redis = getRedisClient();
      const key = buildUserUrlsKey(userId, keyPrefix);
      return redis.sMembers(key);
    },

    async isMember(userId: string, code: string): Promise<boolean> {
      const redis = getRedisClient();
      const key = buildUserUrlsKey(userId, keyPrefix);
      const result = await redis.sIsMember(key, code);
      return result === 1;
    },

    async countUrls(userId: string): Promise<number> {
      const redis = getRedisClient();
      const key = buildUserUrlsKey(userId, keyPrefix);
      return redis.sCard(key);
    },

    async compareUsers(
      userId: string,
      otherUserId: string,
      operation: UserUrlSetOperation,
    ): Promise<string[]> {
      const redis = getRedisClient();
      const firstKey = buildUserUrlsKey(userId, keyPrefix);
      const secondKey = buildUserUrlsKey(otherUserId, keyPrefix);

      switch (operation) {
        case 'intersection':
          return redis.sInter([firstKey, secondKey]);
        case 'union':
          return redis.sUnion([firstKey, secondKey]);
        case 'difference':
          return redis.sDiff([firstKey, secondKey]);
        default: {
          const exhaustive: never = operation;
          throw new Error(`Unsupported set operation: ${String(exhaustive)}`);
        }
      }
    },
  };
}
