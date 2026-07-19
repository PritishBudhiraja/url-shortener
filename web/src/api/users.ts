import { queryOptions } from '@tanstack/react-query';
import { apiRequest, buildQuery } from '@/api/client';
import { queryKeys } from '@/lib/query-keys';
import type {
  UserUrlOwnershipResult,
  UserUrlSetCompareResult,
  UserUrlSetOperation,
  UserUrlsListResult,
} from '@/types';

export async function fetchUserUrls(
  userId: string,
  activeOnly?: boolean,
): Promise<UserUrlsListResult> {
  const { data } = await apiRequest<UserUrlsListResult>(
    `/users/${userId}/urls${buildQuery({ activeOnly })}`,
  );
  return data;
}

export async function fetchUserUrlOwnership(
  userId: string,
  code: string,
): Promise<UserUrlOwnershipResult> {
  const { data } = await apiRequest<UserUrlOwnershipResult>(`/users/${userId}/urls/${code}/owned`);
  return data;
}

export async function compareUserUrls(
  userId: string,
  otherUserId: string,
  operation: UserUrlSetOperation = 'intersection',
): Promise<UserUrlSetCompareResult> {
  const { data } = await apiRequest<UserUrlSetCompareResult>(
    `/users/${userId}/urls/compare/${otherUserId}${buildQuery({ operation })}`,
  );
  return data;
}

export const userUrlsQueryOptions = (userId: string, activeOnly?: boolean) =>
  queryOptions({
    queryKey: queryKeys.users.urls(userId, activeOnly),
    queryFn: () => fetchUserUrls(userId, activeOnly),
    enabled: userId.length > 0,
  });
