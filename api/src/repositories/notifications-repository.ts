import { getRedisClient } from '../redis/client.js';
import type { ClickNotificationPayload, NotificationScope } from '../types/notification.js';

export const GLOBAL_CLICKS_CHANNEL = 'notifications:clicks';

export type NotificationsRepository = {
  publishClickNotification: (payload: ClickNotificationPayload) => Promise<number>;
  getSubscriberCount: (scope: NotificationScope, id?: string | undefined) => Promise<number>;
  resolveChannel: (scope: NotificationScope, id?: string | undefined) => string;
};

export function buildGlobalClicksChannel(keyPrefix = ''): string {
  return `${keyPrefix}${GLOBAL_CLICKS_CHANNEL}`;
}

export function buildUrlNotificationChannel(code: string, keyPrefix = ''): string {
  return `${keyPrefix}notifications:url:{${code}}`;
}

export function buildUserNotificationChannel(userId: string, keyPrefix = ''): string {
  return `${keyPrefix}notifications:user:{${userId}}`;
}

export function createNotificationsRepository(keyPrefix = ''): NotificationsRepository {
  const globalChannel = buildGlobalClicksChannel(keyPrefix);

  function resolveChannel(scope: NotificationScope, id?: string): string {
    if (scope === 'global') {
      return globalChannel;
    }

    if (scope === 'url') {
      if (id === undefined || id.length === 0) {
        throw new Error('URL scope requires a short code');
      }

      return buildUrlNotificationChannel(id, keyPrefix);
    }

    if (id === undefined || id.length === 0) {
      throw new Error('User scope requires a userId');
    }

    return buildUserNotificationChannel(id, keyPrefix);
  }

  return {
    resolveChannel,

    async publishClickNotification(payload: ClickNotificationPayload): Promise<number> {
      const redis = getRedisClient();
      const message = JSON.stringify(payload);

      const [globalReceivers, urlReceivers, userReceivers] = await Promise.all([
        redis.publish(globalChannel, message),
        redis.publish(buildUrlNotificationChannel(payload.code, keyPrefix), message),
        redis.publish(buildUserNotificationChannel(payload.ownerId, keyPrefix), message),
      ]);

      return globalReceivers + urlReceivers + userReceivers;
    },

    async getSubscriberCount(scope: NotificationScope, id?: string): Promise<number> {
      const redis = getRedisClient();
      const channel = resolveChannel(scope, id);
      const counts = await redis.pubSubNumSub(channel);
      return counts[channel] ?? 0;
    },
  };
}
