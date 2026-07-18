import { createHash } from 'node:crypto';

export function hashIpAddress(ipAddress: string): string {
  return createHash('sha256').update(ipAddress).digest('hex').slice(0, 16);
}
