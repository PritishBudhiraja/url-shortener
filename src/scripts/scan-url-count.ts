import { parseEnv } from '../config/env.js';
import { connectRedis, disconnectRedis } from '../redis/client.js';
import { scanKeys } from '../redis/scan-keys.js';
import { buildUrlKey } from '../repositories/url-repository.js';
import { generateShortCode } from '../utils/short-code.js';

const URL_COUNT = 1_000;
const KEY_PREFIX = `script:scan-demo:${Date.now()}:`;

async function seedUrls(): Promise<void> {
  const env = parseEnv();
  const logger = {
    info: (obj: Record<string, unknown>, message?: string) => {
      console.log(message ?? 'info', obj);
    },
    warn: (obj: Record<string, unknown> | string, message?: string) => {
      console.warn(message ?? 'warn', obj);
    },
    error: (obj: Record<string, unknown>, message?: string) => {
      console.error(message ?? 'error', obj);
    },
  };

  const redis = await connectRedis(env.REDIS_URL, logger);

  console.log(`Creating ${URL_COUNT} URL keys with prefix "${KEY_PREFIX}"`);

  for (let index = 0; index < URL_COUNT; index += 1) {
    const code = generateShortCode();
    const key = buildUrlKey(code, KEY_PREFIX);
    await redis.set(key, `https://example.com/seed/${index}`);
  }

  const pattern = `${KEY_PREFIX}url:{*}`;
  console.log(`Scanning with pattern "${pattern}"`);

  const result = await scanKeys(redis, pattern, {
    count: 100,
    onBatch: (batch) => {
      console.log(
        `  iteration ${batch.iteration}: cursor ${batch.cursorBefore} -> ${batch.cursorAfter}, keys in batch=${batch.keysInBatch}`,
      );
    },
  });

  console.log('');
  console.log(`SCAN iterations: ${result.iterations}`);
  console.log(`Keys collected: ${result.keys.length}`);
  console.log(`Unique keys: ${new Set(result.keys).size}`);
  console.log('');
  console.log(
    'Why loop until cursor 0? SCAN walks the internal hash table incrementally. Each call returns a cursor for the next batch. Cursor 0 means the full keyspace scan finished.',
  );

  if (result.keys.length > 0) {
    await redis.del(result.keys);
    console.log(`Cleaned up ${result.keys.length} seeded keys.`);
  }

  await disconnectRedis();
}

seedUrls().catch((error: unknown) => {
  console.error('scan-url-count script failed', error);
  process.exit(1);
});
