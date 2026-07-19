import { describe, expect, it } from 'vitest';
import { createUrlSchema, isValidShortCode, shortCodeSchema } from '../src/schemas.js';

describe('shared schemas', () => {
  it('validates short codes', () => {
    expect(isValidShortCode('abc123')).toBe(true);
    expect(isValidShortCode('bad!')).toBe(false);
    expect(shortCodeSchema.safeParse('abc123').success).toBe(true);
  });

  it('requires latitude and longitude together', () => {
    const onlyLat = createUrlSchema.safeParse({
      url: 'https://example.com',
      latitude: 12,
    });

    expect(onlyLat.success).toBe(false);
  });

  it('accepts a valid create URL payload', () => {
    const parsed = createUrlSchema.safeParse({
      url: 'https://example.com/path',
      ownerId: 'user-1',
      isPrivate: true,
    });

    expect(parsed.success).toBe(true);
  });
});
