import { API_BASE_URL, REQUEST_TIMEOUT_MS } from '@/lib/constants';
import { ApiError, type ApiErrorBody } from '@/lib/errors';

export type RateLimitHeaders = {
  limit?: number;
  remaining?: number;
  resetAtEpochMs?: number;
};

export type ApiResponse<T> = {
  data: T;
  rateLimit?: RateLimitHeaders;
};

function parseRateLimitHeaders(response: Response): RateLimitHeaders | undefined {
  const limitHeader = response.headers.get('X-RateLimit-Limit');
  const remainingHeader = response.headers.get('X-RateLimit-Remaining');
  const resetHeader = response.headers.get('X-RateLimit-Reset');

  if (!limitHeader && !remainingHeader && !resetHeader) {
    return undefined;
  }

  return {
    limit: limitHeader ? Number(limitHeader) : undefined,
    remaining: remainingHeader ? Number(remainingHeader) : undefined,
    resetAtEpochMs: resetHeader ? Number(resetHeader) : undefined,
  };
}

async function parseErrorBody(response: Response): Promise<ApiErrorBody> {
  try {
    const body = (await response.json()) as ApiErrorBody;
    return body;
  } catch {
    return { error: 'request_failed', message: response.statusText };
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<ApiResponse<T>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const headers = new Headers(options.headers);
  if (options.body !== undefined && options.body !== null && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      signal: controller.signal,
      headers,
    });

    const rateLimit = parseRateLimitHeaders(response);

    if (!response.ok) {
      throw new ApiError(response.status, await parseErrorBody(response));
    }

    if (response.status === 204) {
      return { data: undefined as T, rateLimit };
    }

    const data = (await response.json()) as T;
    return { data, rateLimit };
  } finally {
    clearTimeout(timeout);
  }
}

export function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      searchParams.set(key, String(value));
    }
  }

  const query = searchParams.toString();
  return query ? `?${query}` : '';
}
