import { getRedisClient } from '../redis/client.js';
import type { ClickEvent, ClickEventFields } from '../types/click-event.js';

export const CLICK_EVENTS_STREAM_KEY = 'stream:click-events';
export const CLICK_ANALYTICS_GROUP = 'click-analytics';
export const MAX_CLICK_EVENTS = 10_000;

export type ClickEventsRepository = {
  appendEvent: (event: ClickEventFields) => Promise<string>;
  listRecentEvents: (limit: number, code?: string | undefined) => Promise<ClickEvent[]>;
  getStreamLength: () => Promise<number>;
  ensureConsumerGroup: () => Promise<void>;
  readGroupEvents: (consumer: string, count: number) => Promise<ClickEvent[]>;
  acknowledgeEvents: (ids: string[]) => Promise<number>;
};

export function buildClickEventsStreamKey(keyPrefix = ''): string {
  return `${keyPrefix}${CLICK_EVENTS_STREAM_KEY}`;
}

function toClickEvent(id: string, message: Record<string, string>): ClickEvent | null {
  const { code, timestamp, ipHash, userAgent, referrer } = message;

  if (
    typeof code !== 'string' ||
    typeof timestamp !== 'string' ||
    typeof ipHash !== 'string' ||
    typeof userAgent !== 'string' ||
    typeof referrer !== 'string'
  ) {
    return null;
  }

  return {
    id,
    code,
    timestamp,
    ipHash,
    userAgent,
    referrer,
  };
}

function isBusyGroupError(error: unknown): boolean {
  return error instanceof Error && error.message.includes('BUSYGROUP');
}

export function createClickEventsRepository(keyPrefix = ''): ClickEventsRepository {
  const streamKey = buildClickEventsStreamKey(keyPrefix);

  return {
    async appendEvent(event: ClickEventFields): Promise<string> {
      const redis = getRedisClient();

      return redis.xAdd(
        streamKey,
        '*',
        {
          code: event.code,
          timestamp: event.timestamp,
          ipHash: event.ipHash,
          userAgent: event.userAgent,
          referrer: event.referrer,
        },
        {
          TRIM: {
            strategy: 'MAXLEN',
            strategyModifier: '~',
            threshold: MAX_CLICK_EVENTS,
          },
        },
      );
    },

    async listRecentEvents(limit: number, code?: string): Promise<ClickEvent[]> {
      const redis = getRedisClient();
      const rawMessages = await redis.xRevRange(streamKey, '+', '-', { COUNT: limit });

      const events = rawMessages
        .map((entry) => toClickEvent(entry.id, entry.message as Record<string, string>))
        .filter((entry): entry is ClickEvent => entry !== null);

      if (code === undefined) {
        return events;
      }

      return events.filter((event) => event.code === code);
    },

    async getStreamLength(): Promise<number> {
      const redis = getRedisClient();
      return redis.xLen(streamKey);
    },

    async ensureConsumerGroup(): Promise<void> {
      const redis = getRedisClient();

      try {
        await redis.xGroupCreate(streamKey, CLICK_ANALYTICS_GROUP, '0', { MKSTREAM: true });
      } catch (error) {
        if (!isBusyGroupError(error)) {
          throw error;
        }
      }
    },

    async readGroupEvents(consumer: string, count: number): Promise<ClickEvent[]> {
      const redis = getRedisClient();
      await this.ensureConsumerGroup();

      const response = await redis.xReadGroup(
        CLICK_ANALYTICS_GROUP,
        consumer,
        { key: streamKey, id: '>' },
        { COUNT: count },
      );

      if (response === null) {
        return [];
      }

      const streamBlock = response.find((entry) => entry.name === streamKey);

      if (streamBlock === undefined) {
        return [];
      }

      const messages = streamBlock.messages as Array<{
        id: string;
        message: Record<string, string>;
      }>;

      return messages
        .map((entry) => toClickEvent(entry.id, entry.message))
        .filter((entry): entry is ClickEvent => entry !== null);
    },

    async acknowledgeEvents(ids: string[]): Promise<number> {
      if (ids.length === 0) {
        return 0;
      }

      const redis = getRedisClient();
      return redis.xAck(streamKey, CLICK_ANALYTICS_GROUP, ids);
    },
  };
}
