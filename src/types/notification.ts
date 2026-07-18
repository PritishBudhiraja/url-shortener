export type ClickNotificationPayload = {
  type: 'click';
  code: string;
  ownerId: string;
  clickCount: number;
  timestamp: string;
  ipHash: string;
  userAgent: string;
  referrer: string;
};

export type NotificationScope = 'global' | 'url' | 'user';

export type NotificationChannelInfo = {
  scope: NotificationScope;
  channel: string;
  subscriberCount: number;
};

export type NotificationSubscriberCounts = {
  channels: NotificationChannelInfo[];
};
