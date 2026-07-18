import {
  CLICK_ANALYTICS_GROUP,
  type ClickEventsRepository,
} from '../repositories/click-events-repository.js';
import type { SpecializedAnalyticsRepository } from '../repositories/specialized-analytics-repository.js';
import type { UrlRepository } from '../repositories/url-repository.js';
import type {
  AckClickEventsResult,
  ClickEventsListResult,
  ClickStreamCountResult,
  ConsumeClickEventsResult,
} from '../types/click-event.js';
import type {
  DailyClickBitmapResult,
  GeoNearbyResult,
  UniqueVisitorsResult,
} from '../types/specialized-analytics.js';
import { createUrlExistenceChecker } from './ensure-url-exists.js';

export type AnalyticsService = {
  listClickEvents: (limit: number, code?: string | undefined) => Promise<ClickEventsListResult>;
  getClickStreamCount: () => Promise<ClickStreamCountResult>;
  consumeClickEvents: (consumer: string, count: number) => Promise<ConsumeClickEventsResult>;
  acknowledgeClickEvents: (ids: string[]) => Promise<AckClickEventsResult>;
  getDailyClickBitmap: (date?: string | undefined) => Promise<DailyClickBitmapResult>;
  getUniqueVisitorEstimate: (code: string) => Promise<UniqueVisitorsResult | null>;
  findNearbyUrls: (
    longitude: number,
    latitude: number,
    radiusKm: number,
    limit?: number | undefined,
  ) => Promise<GeoNearbyResult>;
};

export type AnalyticsServiceDependencies = {
  repository: UrlRepository;
  clickEventsRepository: ClickEventsRepository;
  specializedAnalyticsRepository: SpecializedAnalyticsRepository;
};

export function createAnalyticsService(deps: AnalyticsServiceDependencies): AnalyticsService {
  const { repository, clickEventsRepository, specializedAnalyticsRepository } = deps;

  const ensureUrlExists = createUrlExistenceChecker(repository);

  return {
    async listClickEvents(limit: number, code?: string): Promise<ClickEventsListResult> {
      const events = await clickEventsRepository.listRecentEvents(limit, code);

      return {
        events,
        count: events.length,
      };
    },

    async getClickStreamCount(): Promise<ClickStreamCountResult> {
      const length = await clickEventsRepository.getStreamLength();

      return { length };
    },

    async consumeClickEvents(consumer: string, count: number): Promise<ConsumeClickEventsResult> {
      const events = await clickEventsRepository.readGroupEvents(consumer, count);

      return {
        consumerGroup: CLICK_ANALYTICS_GROUP,
        consumer,
        events,
        count: events.length,
      };
    },

    async acknowledgeClickEvents(ids: string[]): Promise<AckClickEventsResult> {
      const acknowledged = await clickEventsRepository.acknowledgeEvents(ids);

      return {
        consumerGroup: CLICK_ANALYTICS_GROUP,
        acknowledged,
      };
    },

    async getDailyClickBitmap(date?: string): Promise<DailyClickBitmapResult> {
      return specializedAnalyticsRepository.getDailyClickBitmap(date);
    },

    async getUniqueVisitorEstimate(code: string): Promise<UniqueVisitorsResult | null> {
      if (!(await ensureUrlExists(code))) {
        return null;
      }

      return specializedAnalyticsRepository.getUniqueVisitorEstimate(code);
    },

    async findNearbyUrls(
      longitude: number,
      latitude: number,
      radiusKm: number,
      limit?: number,
    ): Promise<GeoNearbyResult> {
      return specializedAnalyticsRepository.findNearbyUrls(longitude, latitude, radiusKm, limit);
    },
  };
}
