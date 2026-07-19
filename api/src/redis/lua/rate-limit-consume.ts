import { type CommandParser, defineScript } from 'redis';

export type RateLimitConsumeScriptReply = number;

export const rateLimitConsumeScript = defineScript({
  NUMBER_OF_KEYS: 1,
  SCRIPT: `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
return count
`,
  parseCommand(parser: CommandParser, key: string, windowSeconds: number): void {
    parser.pushKey(key);
    parser.push(String(windowSeconds));
  },
  transformReply(reply: number): RateLimitConsumeScriptReply {
    return reply;
  },
});
