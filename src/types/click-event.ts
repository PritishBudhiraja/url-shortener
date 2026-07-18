export type ClickEventFields = {
  code: string;
  timestamp: string;
  ipHash: string;
  userAgent: string;
  referrer: string;
};

export type ClickEvent = ClickEventFields & {
  id: string;
};

export type ClickEventsListResult = {
  events: ClickEvent[];
  count: number;
};

export type ClickStreamCountResult = {
  length: number;
};

export type ConsumeClickEventsResult = {
  consumerGroup: string;
  consumer: string;
  events: ClickEvent[];
  count: number;
};

export type AckClickEventsResult = {
  consumerGroup: string;
  acknowledged: number;
};
