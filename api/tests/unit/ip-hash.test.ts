import { describe, expect, it } from 'vitest';
import { hashIpAddress } from '../../src/utils/ip-hash.js';

describe('hashIpAddress', () => {
  it('returns a stable truncated sha256 hash', () => {
    const first = hashIpAddress('203.0.113.10');
    const second = hashIpAddress('203.0.113.10');

    expect(first).toHaveLength(16);
    expect(second).toBe(first);
  });

  it('hashes different ip addresses differently', () => {
    expect(hashIpAddress('203.0.113.10')).not.toBe(hashIpAddress('203.0.113.11'));
  });
});
