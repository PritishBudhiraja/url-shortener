import { disconnectRedis } from '../../src/redis/client.js';

/**
 * Test seam that fully tears down the shared Redis client between tests.
 * Kept in the test helpers so production code carries no test-only exports.
 */
export async function resetRedisClientForTests(): Promise<void> {
  await disconnectRedis();
}
