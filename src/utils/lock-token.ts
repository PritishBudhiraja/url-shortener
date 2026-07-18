import { randomUUID } from 'node:crypto';

export function generateLockToken(): string {
  return randomUUID();
}
