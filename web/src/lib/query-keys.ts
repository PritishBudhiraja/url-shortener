export const queryKeys = {
  urls: {
    all: ['urls'] as const,
    detail: (code: string) => ['urls', code] as const,
    visits: (code: string) => ['urls', code, 'visits'] as const,
    lock: (code: string) => ['urls', code, 'lock'] as const,
    counters: (code: string) => ['urls', code, 'counters'] as const,
  },
  users: {
    all: ['users'] as const,
    urls: (userId: string, activeOnly?: boolean) =>
      ['users', userId, 'urls', { activeOnly }] as const,
    ownership: (userId: string, code: string) => ['users', userId, 'urls', code, 'owned'] as const,
  },
  leaderboard: {
    all: ['leaderboard'] as const,
    top: (limit?: number) => ['leaderboard', 'top', { limit }] as const,
    byScore: (minScore: number) => ['leaderboard', 'by-score', { minScore }] as const,
    rank: (code: string) => ['leaderboard', 'rank', code] as const,
    score: (code: string) => ['leaderboard', 'score', code] as const,
  },
  analytics: {
    all: ['analytics'] as const,
    clicks: (limit?: number, code?: string) => ['analytics', 'clicks', { limit, code }] as const,
    clicksCount: () => ['analytics', 'clicks', 'count'] as const,
    dailyClicks: (date?: string) => ['analytics', 'daily-clicks', { date }] as const,
    uniqueVisitors: (code: string) => ['analytics', 'unique-visitors', code] as const,
    geoNearby: (lat: number, lng: number, radiusKm?: number) =>
      ['analytics', 'geo', 'nearby', { lat, lng, radiusKm }] as const,
  },
  rateLimit: {
    status: (scope: 'create' | 'redirect') => ['rate-limit', 'status', scope] as const,
  },
  cache: {
    status: (code: string) => ['cache', 'status', code] as const,
  },
  ops: {
    health: () => ['ops', 'health'] as const,
    readiness: () => ['ops', 'readiness'] as const,
    redisInfo: () => ['ops', 'redis-info'] as const,
    keyspace: (prefix?: string) => ['ops', 'keyspace', { prefix }] as const,
    seedStatus: () => ['ops', 'seed', 'status'] as const,
  },
  notifications: {
    subscribers: (scope: string, code?: string, userId?: string) =>
      ['notifications', 'subscribers', { scope, code, userId }] as const,
  },
} as const;
