import { buildApp } from './app.js';
import { parseEnv } from './config/env.js';
import { connectRedis, disconnectRedis } from './redis/client.js';

async function start(): Promise<void> {
  const env = parseEnv();
  const app = await buildApp({ env });

  await connectRedis(env.REDIS_URL, app.log);

  await app.listen({
    host: env.HOST,
    port: env.PORT,
  });

  app.log.info(
    {
      host: env.HOST,
      port: env.PORT,
      redisUrl: env.REDIS_URL,
    },
    'Server started',
  );

  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    app.log.info({ signal }, 'Graceful shutdown started');

    try {
      await app.close();
      await disconnectRedis();
      app.log.info('Graceful shutdown completed');
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, 'Graceful shutdown failed');
      process.exit(1);
    }
  };

  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });

  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

start().catch((error: unknown) => {
  console.error('Failed to start server', error);
  process.exit(1);
});
