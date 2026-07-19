import { describe, expect, it } from 'vitest';
import { classifyTtlMismatch, parseCodeFromUrlKey } from '../../src/scripts/ttl-audit.js';

describe('ttl-audit helpers', () => {
  it('parses a code from a url key', () => {
    expect(parseCodeFromUrlKey('test:prefix:url:{abc123}')).toBe('abc123');
    expect(parseCodeFromUrlKey('test:prefix:url:{abc123}:meta')).toBeNull();
  });

  it('classifies ttl mismatch reasons', () => {
    expect(classifyTtlMismatch(300, 60)).toBe('ttl_drift');
    expect(classifyTtlMismatch(-2, 120)).toBe('orphaned_meta_url_missing');
    expect(classifyTtlMismatch(120, -2)).toBe('orphaned_url_meta_missing');
    expect(classifyTtlMismatch(-1, -1)).toBeNull();
    expect(classifyTtlMismatch(300, 300)).toBeNull();
  });
});
