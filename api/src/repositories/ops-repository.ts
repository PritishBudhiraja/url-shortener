import { getRedisClient } from '../redis/client.js';
import { scanKeys } from '../redis/scan-keys.js';
import type { KeyspaceSummary, ReadinessResult, RedisInfoSummary } from '../types/ops.js';

const MEMORY_LIMIT_BYTES = 512 * 1024 * 1024;

export type OpsRepository = {
  getRedisInfoSummary: () => Promise<RedisInfoSummary>;
  getKeyspaceSummary: (prefix: string) => Promise<KeyspaceSummary>;
  getReadiness: () => Promise<ReadinessResult>;
};

function parseInfoField(info: string, field: string): string | undefined {
  const match = info.match(new RegExp(`${field}:(.+)`));
  return match?.[1]?.trim();
}

export function createOpsRepository(keyPrefix = ''): OpsRepository {
  return {
    async getRedisInfoSummary(): Promise<RedisInfoSummary> {
      const redis = getRedisClient();
      const info = await redis.info('memory');
      const serverInfo = await redis.info('server');
      const keyspaceInfo = await redis.info('keyspace');
      const clientsInfo = await redis.info('clients');

      const dbMatch = keyspaceInfo.match(/db0:keys=(\d+)/);
      const totalKeysEstimate = dbMatch?.[1] !== undefined ? Number.parseInt(dbMatch[1], 10) : 0;

      return {
        redisVersion: parseInfoField(serverInfo, 'redis_version') ?? 'unknown',
        uptimeSeconds: Number.parseInt(parseInfoField(serverInfo, 'uptime_in_seconds') ?? '0', 10),
        connectedClients: Number.parseInt(
          parseInfoField(clientsInfo, 'connected_clients') ?? '0',
          10,
        ),
        usedMemoryHuman: parseInfoField(info, 'used_memory_human') ?? 'unknown',
        totalKeysEstimate,
      };
    },

    async getKeyspaceSummary(prefix: string): Promise<KeyspaceSummary> {
      const redis = getRedisClient();
      const effectivePrefix = prefix.length > 0 ? prefix : keyPrefix;
      const scanPattern = effectivePrefix.length > 0 ? `${effectivePrefix}*` : '*';
      const result = await scanKeys(redis, scanPattern);

      const patternCounts = new Map<string, number>();

      for (const key of result.keys) {
        const normalized = key.replace(/^test:[^:]+:/, 'test:*:');
        const bucket = normalized.split(':').slice(0, 2).join(':');
        patternCounts.set(bucket, (patternCounts.get(bucket) ?? 0) + 1);
      }

      const patterns = [...patternCounts.entries()]
        .map(([pattern, count]) => ({ pattern, count }))
        .sort((left, right) => right.count - left.count)
        .slice(0, 12);

      return {
        prefix: effectivePrefix,
        scannedKeys: result.keys.length,
        patterns,
      };
    },

    async getReadiness(): Promise<ReadinessResult> {
      const redis = getRedisClient();

      try {
        const pong = await redis.ping();
        const pingOk = pong === 'PONG';
        const info = await this.getRedisInfoSummary();
        const memoryInfo = await redis.info('memory');
        const usedMemory = Number.parseInt(parseInfoField(memoryInfo, 'used_memory') ?? '0', 10);
        const memoryUnderLimit = usedMemory < MEMORY_LIMIT_BYTES;

        const ready = pingOk && memoryUnderLimit;

        return {
          status: ready ? 'ready' : 'degraded',
          redis: pingOk ? 'connected' : 'disconnected',
          checks: {
            ping: pingOk,
            memoryUnderLimit,
          },
          info,
        };
      } catch {
        return {
          status: 'degraded',
          redis: 'disconnected',
          checks: {
            ping: false,
            memoryUnderLimit: false,
          },
        };
      }
    },
  };
}
