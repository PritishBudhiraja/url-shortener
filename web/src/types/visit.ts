export type VisitRecord = {
  timestamp: string;
  ipHash: string;
  userAgent: string;
  referrer: string;
};

export type RecentVisitsResult = {
  code: string;
  visits: VisitRecord[];
  count: number;
};
