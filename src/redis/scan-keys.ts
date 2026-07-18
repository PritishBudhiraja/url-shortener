import type { AppRedisClient } from './client.js';

export type ScanKeysResult = {
  keys: string[];
  iterations: number;
  batches: ScanKeysBatch[];
};

export type ScanKeysBatch = {
  iteration: number;
  cursorBefore: string;
  cursorAfter: string;
  keysInBatch: number;
};

type ScanKeysOptions = {
  count?: number | undefined;
  onBatch?: ((batch: ScanKeysBatch) => void) | undefined;
};

export async function scanKeys(
  redis: AppRedisClient,
  pattern: string,
  options: ScanKeysOptions = {},
): Promise<ScanKeysResult> {
  const count = options.count ?? 100;
  const keys: string[] = [];
  const batches: ScanKeysBatch[] = [];
  let cursor = '0';
  let iterations = 0;

  do {
    iterations += 1;
    const cursorBefore = cursor;

    const result = await redis.scan(cursor, {
      MATCH: pattern,
      COUNT: count,
    });

    cursor = result.cursor;
    keys.push(...result.keys);

    const batch: ScanKeysBatch = {
      iteration: iterations,
      cursorBefore,
      cursorAfter: cursor,
      keysInBatch: result.keys.length,
    };

    batches.push(batch);
    options.onBatch?.(batch);
  } while (cursor !== '0');

  return { keys, iterations, batches };
}
