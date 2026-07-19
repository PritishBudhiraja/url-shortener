import { describe, expect, it } from 'vitest';
import { generateShortCode, isValidShortCode } from '../../src/utils/short-code.js';

describe('short-code utils', () => {
  it('generates codes with the expected length and charset', () => {
    const code = generateShortCode();

    expect(code).toHaveLength(8);
    expect(isValidShortCode(code)).toBe(true);
  });

  it('generates different codes across calls', () => {
    const codes = new Set(Array.from({ length: 20 }, () => generateShortCode()));

    expect(codes.size).toBeGreaterThan(1);
  });

  it('rejects invalid short code formats', () => {
    expect(isValidShortCode('abc')).toBe(false);
    expect(isValidShortCode('bad-code!')).toBe(false);
    expect(isValidShortCode('validCode1')).toBe(true);
  });
});
