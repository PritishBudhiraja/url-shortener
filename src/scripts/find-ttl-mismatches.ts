import { parseEnv } from '../config/env.js';
import { connectRedis, disconnectRedis } from '../redis/client.js';
import { scanKeys } from '../redis/scan-keys.js';
import { buildUrlKeysForCode, findTtlMismatches } from './ttl-audit.js';

const KEY_PREFIX = `script:ttl-audit:${Date.now()}:`;

async function seedMismatchExamples(): Promise<string[]> {
  const env = parseEnv();
  const logger = {
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  };
  const redis = await connectRedis(env.REDIS_URL, logger);
  const seededKeys: string[] = [];

  const driftCode = 'drift01';
  const driftKeys = buildUrlKeysForCode(driftCode, KEY_PREFIX);
  await redis.set(driftKeys.urlKey, 'https://example.com/drift', { EX: 300 });
  await redis.hSet(driftKeys.metaKey, {
    ownerId: 'audit',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    clickCount: '0',
    isPrivate: 'false',
  });
  await redis.expire(driftKeys.metaKey, 60);
  seededKeys.push(driftKeys.urlKey, driftKeys.metaKey);

  const orphanMetaCode = 'orphan1';
  const orphanMetaKeys = buildUrlKeysForCode(orphanMetaCode, KEY_PREFIX);
  await redis.hSet(orphanMetaKeys.metaKey, {
    ownerId: 'audit',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    clickCount: '0',
    isPrivate: 'true',
  });
  seededKeys.push(orphanMetaKeys.metaKey);

  const orphanUrlCode = 'orphan2';
  const orphanUrlKeys = buildUrlKeysForCode(orphanUrlCode, KEY_PREFIX);
  await redis.set(orphanUrlKeys.urlKey, 'https://example.com/orphan-url', { EX: 120 });
  seededKeys.push(orphanUrlKeys.urlKey);

  const syncedCode = 'synced1';
  const syncedKeys = buildUrlKeysForCode(syncedCode, KEY_PREFIX);
  await redis.set(syncedKeys.urlKey, 'https://example.com/synced', { EX: 600 });
  await redis.hSet(syncedKeys.metaKey, {
    ownerId: 'audit',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    clickCount: '0',
    isPrivate: 'false',
  });
  await redis.expire(syncedKeys.metaKey, 600);
  seededKeys.push(syncedKeys.urlKey, syncedKeys.metaKey);

  await disconnectRedis();

  return seededKeys;
}

async function runAudit(): Promise<void> {
  const env = parseEnv();
  const logger = {
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  };

  console.log(`Seeding TTL mismatch examples under prefix "${KEY_PREFIX}"`);
  const seededKeys = await seedMismatchExamples();

  const redis = await connectRedis(env.REDIS_URL, logger);

  const mismatches = await findTtlMismatches(
    async (pattern) => {
      const result = await scanKeys(redis, pattern, { count: 100 });
      return result.keys;
    },
    async (key) => redis.ttl(key),
    KEY_PREFIX,
  );

  console.log('');
  console.log(`Found ${mismatches.length} TTL mismatches:`);
  for (const mismatch of mismatches) {
    console.log(
      `- code=${mismatch.code} reason=${mismatch.reason} urlTtl=${mismatch.urlTtl} metaTtl=${mismatch.metaTtl}`,
    );
  }

  console.log('');
  console.log(
    'SCAN finds url keys incrementally; this audit compares each url:{code} TTL with url:{code}:meta TTL to detect drift and orphaned keys.',
  );

  if (seededKeys.length > 0) {
    await redis.del(seededKeys);
    console.log(`Cleaned up ${seededKeys.length} seeded audit keys.`);
  }

  await disconnectRedis();
}

runAudit().catch((error: unknown) => {
  console.error('find-ttl-mismatches script failed', error);
  process.exit(1);
});
