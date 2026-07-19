import { queryOptions } from '@tanstack/react-query';
import { apiRequest, buildQuery } from '@/api/client';
import { API_BASE_URL } from '@/lib/constants';
import { queryKeys } from '@/lib/query-keys';
import type { RateLimitResult, RateLimitScope } from '@/types';
import type { SeedResult, SeedStatusResult } from '@/types/seed';

export async function fetchRateLimitStatus(scope: RateLimitScope): Promise<RateLimitResult> {
  const { data } = await apiRequest<RateLimitResult>(`/rate-limit/status${buildQuery({ scope })}`);
  return data;
}

export async function fetchSeedStatus(): Promise<SeedStatusResult> {
  const { data } = await apiRequest<SeedStatusResult>('/ops/seed/status');
  return data;
}

export async function seedDemoData(): Promise<SeedResult> {
  const { data } = await apiRequest<SeedResult>('/ops/seed', { method: 'POST' });
  return data;
}

export async function clearDemoData(): Promise<void> {
  await apiRequest<void>('/ops/seed', { method: 'DELETE' });
}

export function createLiveNotificationsUrl(
  scope: 'global' | 'url' | 'user',
  params?: { code?: string; userId?: string },
): string {
  return `${API_BASE_URL}/notifications/live${buildQuery({ scope, ...params })}`;
}

export const rateLimitStatusQueryOptions = (scope: RateLimitScope) =>
  queryOptions({
    queryKey: queryKeys.rateLimit.status(scope),
    queryFn: () => fetchRateLimitStatus(scope),
    refetchInterval: 10_000,
  });

export const seedStatusQueryOptions = () =>
  queryOptions({
    queryKey: queryKeys.ops.seedStatus(),
    queryFn: fetchSeedStatus,
  });
