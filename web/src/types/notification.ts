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
