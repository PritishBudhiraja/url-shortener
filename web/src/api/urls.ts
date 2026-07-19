import { queryOptions } from '@tanstack/react-query';
import { apiRequest, buildQuery } from '@/api/client';
import { queryKeys } from '@/lib/query-keys';
import type {
  CreateUrlInput,
  CreateUrlResult,
  RecentVisitsResult,
  UpdateUrlMetaInput,
  UrlCounterConsistency,
  UrlLockStatus,
  UrlRecord,
} from '@/types';

export async function createUrl(input: CreateUrlInput): Promise<CreateUrlResult> {
  const { data } = await apiRequest<CreateUrlResult>('/urls', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data;
}

export async function fetchUrl(code: string): Promise<UrlRecord> {
  const { data } = await apiRequest<UrlRecord>(`/urls/${code}`);
  return data;
}

export async function deleteUrl(code: string): Promise<void> {
  await apiRequest<void>(`/urls/${code}`, { method: 'DELETE' });
}

export async function updateUrlMeta(code: string, input: UpdateUrlMetaInput): Promise<UrlRecord> {
  const { data } = await apiRequest<UrlRecord>(`/urls/${code}/meta`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return data;
}

export async function fetchUrlVisits(code: string, limit?: number): Promise<RecentVisitsResult> {
  const { data } = await apiRequest<RecentVisitsResult>(
    `/urls/${code}/visits${buildQuery({ limit })}`,
  );
  return data;
}

export async function fetchUrlLock(code: string): Promise<UrlLockStatus> {
  const { data } = await apiRequest<UrlLockStatus>(`/urls/${code}/lock`);
  return data;
}

export async function fetchUrlCounters(code: string): Promise<UrlCounterConsistency> {
  const { data } = await apiRequest<UrlCounterConsistency>(`/urls/${code}/counters`);
  return data;
}

export const urlQueryOptions = (code: string) =>
  queryOptions({
    queryKey: queryKeys.urls.detail(code),
    queryFn: () => fetchUrl(code),
  });

export const urlVisitsQueryOptions = (code: string, limit = 20) =>
  queryOptions({
    queryKey: queryKeys.urls.visits(code),
    queryFn: () => fetchUrlVisits(code, limit),
  });

export const urlLockQueryOptions = (code: string) =>
  queryOptions({
    queryKey: queryKeys.urls.lock(code),
    queryFn: () => fetchUrlLock(code),
  });

export const urlCountersQueryOptions = (code: string) =>
  queryOptions({
    queryKey: queryKeys.urls.counters(code),
    queryFn: () => fetchUrlCounters(code),
  });
