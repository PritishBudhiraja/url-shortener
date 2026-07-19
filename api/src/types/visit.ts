export type VisitRecord = {
  timestamp: string;
  ipHash: string;
  userAgent: string;
  referrer: string;
};

export type CompactVisitRecord = {
  t: string;
  ip: string;
  ua: string;
  ref: string;
};

export type VisitContext = {
  ipAddress: string;
  userAgent: string;
  referrer: string;
};

export type RecentVisitsResult = {
  code: string;
  visits: VisitRecord[];
  count: number;
};

export function toCompactVisit(record: VisitRecord): CompactVisitRecord {
  return {
    t: record.timestamp,
    ip: record.ipHash,
    ua: record.userAgent,
    ref: record.referrer,
  };
}

export function fromCompactVisit(compact: CompactVisitRecord): VisitRecord {
  return {
    timestamp: compact.t,
    ipHash: compact.ip,
    userAgent: compact.ua,
    referrer: compact.ref,
  };
}
