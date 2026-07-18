import { createClient } from 'redis';
import { redisScripts } from './lua/scripts.js';

function createAppRedisClient(url: string) {
  return createClient({
    url,
    scripts: redisScripts,
    socket: {
      reconnectStrategy: (retries) => Math.min(retries * 50, 2_000),
    },
  });
}

export type AppRedisClient = ReturnType<typeof createAppRedisClient>;

export type RedisLogger = {
  info: (obj: Record<string, unknown>, message?: string) => void;
  warn: (obj: Record<string, unknown> | string, message?: string) => void;
  error: (obj: Record<string, unknown>, message?: string) => void;
};

let client: AppRedisClient | undefined;

export function isRedisConnected(): boolean {
  return client?.isOpen ?? false;
}

export async function connectRedis(url: string, logger: RedisLogger): Promise<AppRedisClient> {
  if (client?.isOpen) {
    return client;
  }

  const nextClient = createAppRedisClient(url);

  nextClient.on('error', (error: Error) => {
    logger.error({ err: error }, 'Redis client error');
  });

  nextClient.on('reconnecting', () => {
    logger.warn({}, 'Redis client reconnecting');
  });

  nextClient.on('ready', () => {
    logger.info({}, 'Redis client ready');
  });

  await nextClient.connect();
  client = nextClient;

  return client;
}

export function getRedisClient(): AppRedisClient {
  if (!client?.isOpen) {
    throw new Error('Redis client is not connected. Call connectRedis() during startup.');
  }

  return client;
}

export async function pingRedis(): Promise<string> {
  return getRedisClient().ping();
}

export async function disconnectRedis(): Promise<void> {
  if (!client?.isOpen) {
    client = undefined;
    return;
  }

  await client.quit();
  client = undefined;
}
