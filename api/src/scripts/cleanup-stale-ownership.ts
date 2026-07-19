import { getRedisClient } from '../redis/client.js';
import { scanKeys } from '../redis/scan-keys.js';
import { buildUrlKey } from '../repositories/url-repository.js';
import { createUserUrlsRepository } from '../repositories/user-urls-repository.js';
import type { StaleOwnershipCleanupResult } from '../types/user.js';

export function parseUserIdFromOwnershipKey(key: string): string | null {
  const match = key.match(/user:\{([^}]+)\}:urls$/);
  return match?.[1] ?? null;
}

export async function cleanupStaleOwnership(keyPrefix = ''): Promise<StaleOwnershipCleanupResult> {
  const redis = getRedisClient();
  const userUrlsRepository = createUserUrlsRepository(keyPrefix);

  const pattern = `${keyPrefix}user:{*}:urls`;
  const scanResult = await scanKeys(redis, pattern, { count: 100 });

  let membersChecked = 0;
  let staleMembersRemoved = 0;

  for (const userKey of scanResult.keys) {
    const userId = parseUserIdFromOwnershipKey(userKey);

    if (userId === null) {
      continue;
    }

    const codes = await redis.sMembers(userKey);
    membersChecked += codes.length;

    for (const code of codes) {
      const urlExists = await redis.exists(buildUrlKey(code, keyPrefix));

      if (urlExists === 0) {
        const removed = await userUrlsRepository.removeUrl(userId, code);
        if (removed) {
          staleMembersRemoved += 1;
        }
      }
    }
  }

  return {
    usersScanned: scanResult.keys.length,
    membersChecked,
    staleMembersRemoved,
  };
}
