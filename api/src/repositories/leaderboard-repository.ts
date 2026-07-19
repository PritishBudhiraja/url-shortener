import { getRedisClient } from '../redis/client.js';
import type { LeaderboardEntry } from '../types/leaderboard.js';

export type LeaderboardRepository = {
  addUrl: (code: string) => Promise<void>;
  incrementClicks: (code: string) => Promise<number>;
  removeUrl: (code: string) => Promise<boolean>;
  getTopUrls: (limit: number) => Promise<LeaderboardEntry[]>;
  getRank: (code: string) => Promise<number | null>;
  getScore: (code: string) => Promise<number | null>;
  getCodesByMinScore: (minScore: number) => Promise<string[]>;
};

export function buildLeaderboardKey(keyPrefix = ''): string {
  return `${keyPrefix}leaderboard:urls`;
}

function toLeaderboardEntries(codes: string[], scores: number[]): LeaderboardEntry[] {
  return codes.map((code, index) => {
    const score = scores[index];

    if (score === undefined) {
      throw new Error('Leaderboard score missing for code');
    }

    return {
      rank: index + 1,
      code,
      clickCount: score,
    };
  });
}

export function createLeaderboardRepository(keyPrefix = ''): LeaderboardRepository {
  const key = buildLeaderboardKey(keyPrefix);

  return {
    async addUrl(code: string): Promise<void> {
      const redis = getRedisClient();
      await redis.zAdd(key, { score: 0, value: code });
    },

    async incrementClicks(code: string): Promise<number> {
      const redis = getRedisClient();
      return redis.zIncrBy(key, 1, code);
    },

    async removeUrl(code: string): Promise<boolean> {
      const redis = getRedisClient();
      const removedCount = await redis.zRem(key, code);
      return removedCount === 1;
    },

    async getTopUrls(limit: number): Promise<LeaderboardEntry[]> {
      const redis = getRedisClient();
      const results = await redis.zRangeWithScores(key, 0, limit - 1, { REV: true });

      const codes = results.map((entry) => entry.value);
      const scores = results.map((entry) => entry.score);

      return toLeaderboardEntries(codes, scores);
    },

    async getRank(code: string): Promise<number | null> {
      const redis = getRedisClient();
      const rank = await redis.zRevRank(key, code);

      if (rank === null) {
        return null;
      }

      return rank + 1;
    },

    async getScore(code: string): Promise<number | null> {
      const redis = getRedisClient();
      return redis.zScore(key, code);
    },

    async getCodesByMinScore(minScore: number): Promise<string[]> {
      const redis = getRedisClient();
      return redis.zRangeByScore(key, minScore, '+inf');
    },
  };
}
