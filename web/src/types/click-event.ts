export type ClickEvent = {
  id: string;
  code: string;
  timestamp: string;
  ipHash: string;
  userAgent: string;
  referrer: string;
};

export type ClickEventsListResult = {
  events: ClickEvent[];
  count: number;
};

export type ClickStreamCountResult = {
  length: number;
};
