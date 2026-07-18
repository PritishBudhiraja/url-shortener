import { buildUrlMetaKey } from '../repositories/url-meta-repository.js';
import { buildUrlKey } from '../repositories/url-repository.js';

export type TtlMismatch = {
  code: string;
  urlKey: string;
  metaKey: string;
  urlTtl: number;
  metaTtl: number;
  reason: string;
};

export function parseCodeFromMetaKey(key: string): string | null {
  const match = key.match(/url:\{([^}]+)\}:meta$/);
  return match?.[1] ?? null;
}

export function parseCodeFromUrlKey(key: string): string | null {
  const match = key.match(/url:\{([^}]+)\}$/);
  return match?.[1] ?? null;
}

export function classifyTtlMismatch(urlTtl: number, metaTtl: number): string | null {
  if (urlTtl === -2 && metaTtl === -2) {
    return null;
  }

  if (urlTtl === -2 && metaTtl !== -2) {
    return 'orphaned_meta_url_missing';
  }

  if (urlTtl !== -2 && metaTtl === -2) {
    return 'orphaned_url_meta_missing';
  }

  if (urlTtl === -1 && metaTtl === -1) {
    return null;
  }

  if (urlTtl === -1 && metaTtl !== -1) {
    return 'url_permanent_meta_expiring';
  }

  if (urlTtl !== -1 && metaTtl === -1) {
    return 'url_expiring_meta_permanent';
  }

  if (Math.abs(urlTtl - metaTtl) > 1) {
    return 'ttl_drift';
  }

  return null;
}

export async function findTtlMismatches(
  scanKeysMatching: (pattern: string) => Promise<string[]>,
  readTtl: (key: string) => Promise<number>,
  keyPrefix = '',
): Promise<TtlMismatch[]> {
  const urlPattern = `${keyPrefix}url:{*}`;
  const metaPattern = `${keyPrefix}url:{*}:meta`;
  const [urlScan, metaScan] = await Promise.all([
    scanKeysMatching(urlPattern),
    scanKeysMatching(metaPattern),
  ]);
  const scannedKeys = [...new Set([...urlScan, ...metaScan])];
  const urlKeys = scannedKeys.filter((key) => !key.endsWith(':meta'));
  const metaKeys = scannedKeys.filter((key) => key.endsWith(':meta'));
  const mismatches: TtlMismatch[] = [];
  const checkedCodes = new Set<string>();

  for (const urlKey of urlKeys) {
    const code = parseCodeFromUrlKey(urlKey);

    if (code === null) {
      continue;
    }

    checkedCodes.add(code);
    const metaKey = buildUrlMetaKey(code, keyPrefix);
    const [urlTtl, metaTtl] = await Promise.all([readTtl(urlKey), readTtl(metaKey)]);
    const reason = classifyTtlMismatch(urlTtl, metaTtl);

    if (reason !== null) {
      mismatches.push({
        code,
        urlKey,
        metaKey,
        urlTtl,
        metaTtl,
        reason,
      });
    }
  }

  for (const metaKey of metaKeys) {
    const code = parseCodeFromMetaKey(metaKey);

    if (code === null || checkedCodes.has(code)) {
      continue;
    }

    const urlKey = buildUrlKey(code, keyPrefix);
    const [urlTtl, metaTtl] = await Promise.all([readTtl(urlKey), readTtl(metaKey)]);
    const reason = classifyTtlMismatch(urlTtl, metaTtl);

    if (reason !== null) {
      mismatches.push({
        code,
        urlKey,
        metaKey,
        urlTtl,
        metaTtl,
        reason,
      });
    }
  }

  return mismatches;
}

export function buildUrlKeysForCode(
  code: string,
  keyPrefix = '',
): {
  urlKey: string;
  metaKey: string;
} {
  return {
    urlKey: buildUrlKey(code, keyPrefix),
    metaKey: buildUrlMetaKey(code, keyPrefix),
  };
}
