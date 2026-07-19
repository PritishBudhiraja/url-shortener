import { getRedisClient } from './client.js';

export async function createRedisSubscriber() {
  const subscriber = getRedisClient().duplicate();
  await subscriber.connect();
  return subscriber;
}

export type RedisSubscriberClient = Awaited<ReturnType<typeof createRedisSubscriber>>;

export async function disconnectRedisSubscriber(subscriber: RedisSubscriberClient): Promise<void> {
  if (!subscriber.isOpen) {
    return;
  }

  await subscriber.quit();
}
