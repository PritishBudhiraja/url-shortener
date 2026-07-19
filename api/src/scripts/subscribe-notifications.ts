import { parseEnv } from '../config/env.js';
import { connectRedis, disconnectRedis } from '../redis/client.js';
import { createRedisSubscriber, disconnectRedisSubscriber } from '../redis/subscriber-client.js';
import {
  buildGlobalClicksChannel,
  buildUrlNotificationChannel,
  buildUserNotificationChannel,
} from '../repositories/notifications-repository.js';

function parseScopeArg(value: string | undefined): 'global' | 'url' | 'user' {
  if (value === 'global' || value === 'url' || value === 'user') {
    return value;
  }

  throw new Error(
    'Usage: npm run script:subscribe-notifications -- <global|url|user> [codeOrUserId]',
  );
}

async function runScript(): Promise<void> {
  const env = parseEnv();
  const logger = {
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  };

  await connectRedis(env.REDIS_URL, logger);

  const scope = parseScopeArg(process.argv[2]);
  const id = process.argv[3];
  const keyPrefix = process.argv[4] ?? '';

  let channel: string;

  if (scope === 'global') {
    channel = buildGlobalClicksChannel(keyPrefix);
  } else if (scope === 'url') {
    if (id === undefined) {
      throw new Error('url scope requires a short code argument');
    }

    channel = buildUrlNotificationChannel(id, keyPrefix);
  } else {
    if (id === undefined) {
      throw new Error('user scope requires a userId argument');
    }

    channel = buildUserNotificationChannel(id, keyPrefix);
  }

  const subscriber = await createRedisSubscriber();

  console.log(`Subscribed to ${channel}`);
  console.log('Waiting for click notifications (Ctrl+C to exit)...');

  await subscriber.subscribe(channel, (message, receivedChannel) => {
    console.log(`[${receivedChannel}] ${message}`);
  });

  const shutdown = async (): Promise<void> => {
    await subscriber.unsubscribe(channel);
    await disconnectRedisSubscriber(subscriber);
    await disconnectRedis();
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void shutdown();
  });

  process.on('SIGTERM', () => {
    void shutdown();
  });
}

runScript().catch((error: unknown) => {
  console.error('subscribe-notifications script failed', error);
  process.exit(1);
});
