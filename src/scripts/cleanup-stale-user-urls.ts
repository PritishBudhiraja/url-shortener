import { parseEnv } from '../config/env.js';
import { connectRedis, disconnectRedis } from '../redis/client.js';
import { cleanupStaleOwnership } from './cleanup-stale-ownership.js';

async function runScript(): Promise<void> {
  const env = parseEnv();
  const logger = {
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  };

  await connectRedis(env.REDIS_URL, logger);

  const keyPrefix = process.argv[2] ?? '';
  const result = await cleanupStaleOwnership(keyPrefix);

  console.log('Stale ownership cleanup finished');
  console.log(`  users scanned: ${result.usersScanned}`);
  console.log(`  members checked: ${result.membersChecked}`);
  console.log(`  stale members removed: ${result.staleMembersRemoved}`);

  await disconnectRedis();
}

runScript().catch((error: unknown) => {
  console.error('cleanup-stale-user-urls script failed', error);
  process.exit(1);
});
