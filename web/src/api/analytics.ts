import { queryOptions } from '@tanstack/react-query';
import { apiRequest, buildQuery } from '@/api/client';
import { queryKeys } from '@/lib/query-keys';
import type {
  ClickEventsListResult,
  ClickStreamCountResult,
  DailyClickBitmapResult,
  GeoNearbyResult,
  TopUrlsResult,
  UniqueVisitorsResult,
  UrlRankResult,
  UrlScoreResult,
  UrlsByScoreResult,
} from '@/types';

export async function fetchClickEvents(limit = 20, code?: string): Promise<ClickEventsListResult> {
  const { data } = await apiRequest<ClickEventsListResult>(
    `/analytics/clicks${buildQuery({ limit, code })}`,
  );
  return data;
}

export async function fetchClickStreamCount(): Promise<ClickStreamCountResult> {
  const { data } = await apiRequest<ClickStreamCountResult>('/analytics/clicks/count');
  return data;
}

export async function fetchDailyClicks(date?: string): Promise<DailyClickBitmapResult> {
  const { data } = await apiRequest<DailyClickBitmapResult>(
    `/analytics/daily-clicks${buildQuery({ date })}`,
  );
  return data;
}

export async function fetchUniqueVisitors(code: string): Promise<UniqueVisitorsResult> {
  const { data } = await apiRequest<UniqueVisitorsResult>(
    `/analytics/urls/${code}/unique-visitors`,
  );
  return data;
}

export async function fetchGeoNearby(
  latitude: number,
  longitude: number,
  radiusKm = 100,
  limit = 20,
): Promise<GeoNearbyResult> {
  const { data } = await apiRequest<GeoNearbyResult>(
    `/analytics/geo/nearby${buildQuery({ latitude, longitude, radiusKm, limit })}`,
  );
  return data;
}

export async function fetchLeaderboard(limit = 10): Promise<TopUrlsResult> {
  const { data } = await apiRequest<TopUrlsResult>(`/leaderboard/urls${buildQuery({ limit })}`);
  return data;
}

export async function fetchLeaderboardByScore(minScore: number): Promise<UrlsByScoreResult> {
  const { data } = await apiRequest<UrlsByScoreResult>(
    `/leaderboard/urls/by-score${buildQuery({ minScore })}`,
  );
  return data;
}

export async function fetchUrlRank(code: string): Promise<UrlRankResult> {
  const { data } = await apiRequest<UrlRankResult>(`/leaderboard/urls/${code}/rank`);
  return data;
}

export async function fetchUrlScore(code: string): Promise<UrlScoreResult> {
  const { data } = await apiRequest<UrlScoreResult>(`/leaderboard/urls/${code}/score`);
  return data;
}

export const clickEventsQueryOptions = (limit = 20, code?: string) =>
  queryOptions({
    queryKey: queryKeys.analytics.clicks(limit, code),
    queryFn: () => fetchClickEvents(limit, code),
  });

export const dailyClicksQueryOptions = (date?: string) =>
  queryOptions({
    queryKey: queryKeys.analytics.dailyClicks(date),
    queryFn: () => fetchDailyClicks(date),
  });

export const uniqueVisitorsQueryOptions = (code: string) =>
  queryOptions({
    queryKey: queryKeys.analytics.uniqueVisitors(code),
    queryFn: () => fetchUniqueVisitors(code),
    enabled: code.length > 0,
  });

export const geoNearbyQueryOptions = (latitude: number, longitude: number, radiusKm = 100) =>
  queryOptions({
    queryKey: queryKeys.analytics.geoNearby(latitude, longitude, radiusKm),
    queryFn: () => fetchGeoNearby(latitude, longitude, radiusKm),
    enabled: Number.isFinite(latitude) && Number.isFinite(longitude),
  });

export const leaderboardQueryOptions = (limit = 10) =>
  queryOptions({
    queryKey: queryKeys.leaderboard.top(limit),
    queryFn: () => fetchLeaderboard(limit),
  });

export const leaderboardByScoreQueryOptions = (minScore: number) =>
  queryOptions({
    queryKey: queryKeys.leaderboard.byScore(minScore),
    queryFn: () => fetchLeaderboardByScore(minScore),
    enabled: minScore >= 0,
  });

export const urlRankQueryOptions = (code: string) =>
  queryOptions({
    queryKey: queryKeys.leaderboard.rank(code),
    queryFn: () => fetchUrlRank(code),
    enabled: code.length > 0,
  });
