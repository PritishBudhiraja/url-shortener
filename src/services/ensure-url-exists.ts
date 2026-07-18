import type { UrlRepository } from '../repositories/url-repository.js';

/**
 * Returns whether a short code currently resolves to a stored URL. Shared by
 * services that must 404 before delegating to a secondary data structure.
 */
export function createUrlExistenceChecker(
  repository: UrlRepository,
): (code: string) => Promise<boolean> {
  return async (code: string): Promise<boolean> => {
    const originalUrl = await repository.getOriginalUrl(code);
    return originalUrl !== null;
  };
}
