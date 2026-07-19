import { queryOptions } from '@tanstack/react-query';
import { apiRequest, buildQuery } from '@/api/client';
import { queryKeys } from '@/lib/query-keys';
import type { UserUrlsListResult } from '@/types';

export async function fetchUserUrls(
  userId: string,
  activeOnly?: boolean,
): Promise<UserUrlsListResult> {
  const { data } = await apiRequest<UserUrlsListResult>(
    `/users/${userId}/urls${buildQuery({ activeOnly })}`,
  );
  return data;
}

export const userUrlsQueryOptions = (userId: string, activeOnly?: boolean) =>
  queryOptions({
    queryKey: queryKeys.users.urls(userId, activeOnly),
    queryFn: () => fetchUserUrls(userId, activeOnly),
    enabled: userId.length > 0,
  });
