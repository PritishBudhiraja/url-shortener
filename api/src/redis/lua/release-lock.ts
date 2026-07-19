import { type CommandParser, defineScript } from 'redis';

export const releaseLockScript = defineScript({
  NUMBER_OF_KEYS: 1,
  SCRIPT: `
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
else
  return 0
end
`,
  parseCommand(parser: CommandParser, lockKey: string, token: string): void {
    parser.pushKey(lockKey);
    parser.push(token);
  },
  transformReply(reply: number): boolean {
    return reply === 1;
  },
});
