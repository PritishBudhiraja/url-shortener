import { type CommandParser, defineScript } from 'redis';

export type CreateUrlAtomicScriptReply = {
  created: boolean;
  createdAt?: string;
};

export const createUrlAtomicScript = defineScript({
  NUMBER_OF_KEYS: 4,
  SCRIPT: `
local setResult = redis.call('SET', KEYS[1], ARGV[1], 'NX')
if not setResult then
  return {0}
end

local expires = tonumber(ARGV[5])
if expires > 0 then
  redis.call('EXPIRE', KEYS[1], expires)
end

redis.call('HSET', KEYS[2],
  'ownerId', ARGV[2],
  'createdAt', ARGV[4],
  'updatedAt', ARGV[4],
  'clickCount', '0',
  'isPrivate', ARGV[3]
)

if expires > 0 then
  redis.call('EXPIRE', KEYS[2], expires)
end

redis.call('SADD', KEYS[3], ARGV[6])
redis.call('ZADD', KEYS[4], 0, ARGV[6])

return {1, ARGV[4]}
`,
  parseCommand(
    parser: CommandParser,
    urlKey: string,
    metaKey: string,
    userUrlsKey: string,
    leaderboardKey: string,
    originalUrl: string,
    ownerId: string,
    isPrivate: string,
    createdAt: string,
    expiresInSeconds: number,
    code: string,
  ): void {
    parser.pushKey(urlKey);
    parser.pushKey(metaKey);
    parser.pushKey(userUrlsKey);
    parser.pushKey(leaderboardKey);
    parser.push(originalUrl, ownerId, isPrivate, createdAt, String(expiresInSeconds), code);
  },
  transformReply(reply: Array<number | string>): CreateUrlAtomicScriptReply {
    if (reply[0] === 0) {
      return { created: false };
    }

    const createdAt = reply[1];

    if (typeof createdAt !== 'string') {
      throw new Error('createUrlAtomic: unexpected script reply');
    }

    return { created: true, createdAt };
  },
});
