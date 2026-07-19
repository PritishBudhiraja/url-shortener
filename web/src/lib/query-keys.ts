export const queryKeys = {
  urls: {
    all: ['urls'] as const,
    detail: (code: string) => ['urls', code] as const,
    visits: (code: string) => ['urls', code, 'visits'] as const,
    counters: (code: string) => ['urls', code, 'counters'] as const,
  },
  users: {
    all: ['users'] as const,
    urls: (userId: string, activeOnly?: boolean) =>
      ['users', userId, 'urls', { activeOnly }] as const,
  },
  leaderboard: {
    all: ['leaderboard'] as const,
    top: (limit?: number) => ['leaderboard', 'top', { limit }] as const,
    byScore: (minScore: number) => ['leaderboard', 'by-score', { minScore }] as const,
    rank: (code: string) => ['leaderboard', 'rank', code] as const,
  },
  analytics: {
    all: ['analytics'] as const,
    clicks: (limit?: number, code?: string) => ['analytics', 'clicks', { limit, code }] as const,
    dailyClicks: (date?: string) => ['analytics', 'daily-clicks', { date }] as const,
    uniqueVisitors: (code: string) => ['analytics', 'unique-visitors', code] as const,
    geoNearby: (lat: number, lng: number, radiusKm?: number) =>
      ['analytics', 'geo', 'nearby', { lat, lng, radiusKm }] as const,
  },
  rateLimit: {
    status: (scope: 'create' | 'redirect') => ['rate-limit', 'status', scope] as const,
  },
  ops: {
    seedStatus: () => ['ops', 'seed', 'status'] as const,
  },
} as const;
