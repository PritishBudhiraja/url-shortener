import type { NotificationsRepository } from '../repositories/notifications-repository.js';
import type { NotificationScope, NotificationSubscriberCounts } from '../types/notification.js';

export type NotificationService = {
  getNotificationSubscriberCount: (
    scope: NotificationScope,
    code?: string | undefined,
    userId?: string | undefined,
  ) => Promise<NotificationSubscriberCounts>;
};

export type NotificationServiceDependencies = {
  notificationsRepository: NotificationsRepository;
};

export function createNotificationService(
  deps: NotificationServiceDependencies,
): NotificationService {
  const { notificationsRepository } = deps;

  return {
    async getNotificationSubscriberCount(
      scope: NotificationScope,
      code?: string,
      userId?: string,
    ): Promise<NotificationSubscriberCounts> {
      const scopeId = scope === 'url' ? code : scope === 'user' ? userId : undefined;
      const channel = notificationsRepository.resolveChannel(scope, scopeId);
      const subscriberCount = await notificationsRepository.getSubscriberCount(scope, scopeId);

      return {
        channels: [
          {
            scope,
            channel,
            subscriberCount,
          },
        ],
      };
    },
  };
}
