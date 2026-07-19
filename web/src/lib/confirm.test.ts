import { describe, expect, it, vi } from 'vitest';
import { confirmClearDemoData, confirmDelete } from '@/lib/confirm';
import { createUrlSchema } from '@/lib/schemas';

describe('confirm helpers', () => {
  it('confirmDelete delegates to window.confirm', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    expect(confirmDelete('abc123')).toBe(true);
    expect(window.confirm).toHaveBeenCalledWith('Delete abc123?');
  });

  it('confirmClearDemoData uses the demo-data prompt', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);

    expect(confirmClearDemoData()).toBe(false);
    expect(window.confirm).toHaveBeenCalledWith(
      'Remove all demo data? Your own URLs will be kept.',
    );
  });
});

describe('createUrlSchema', () => {
  it('parses a valid URL payload', () => {
    const parsed = createUrlSchema.parse({
      url: 'https://example.com',
      ownerId: 'demo-user',
    });

    expect(parsed.url).toBe('https://example.com');
    expect(parsed.ownerId).toBe('demo-user');
  });
});
