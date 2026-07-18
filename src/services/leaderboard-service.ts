import type { LeaderboardRepository } from '../repositories/leaderboard-repository.js';
import type { UrlPipelineRepository } from '../repositories/url-pipeline-repository.js';
import type {
  TopUrlsResult,
  UrlRankResult,
  UrlScoreResult,
  UrlsByScoreResult,
} from '../types/leaderboard.js';

export type LeaderboardService = {
  getTopUrls: (limit: number) => Promise<TopUrlsResult>;
  getUrlRank: (code: string) => Promise<UrlRankResult | null>;
  getUrlScore: (code: string) => Promise<UrlScoreResult | null>;
  getUrlsByMinScore: (minScore: number) => Promise<UrlsByScoreResult>;
};

export type LeaderboardServiceDependencies = {
  leaderboardRepository: LeaderboardRepository;
  urlPipelineRepository: UrlPipelineRepository;
};

export function createLeaderboardService(deps: LeaderboardServiceDependencies): LeaderboardService {
  const { leaderboardRepository, urlPipelineRepository } = deps;

  return {
    async getTopUrls(limit: number): Promise<TopUrlsResult> {
      const entries = await leaderboardRepository.getTopUrls(limit);

      return {
        entries,
        count: entries.length,
      };
    },

    async getUrlRank(code: string): Promise<UrlRankResult | null> {
      const { rank, score } = await urlPipelineRepository.fetchLeaderboardRank(code);

      if (rank === null || score === null) {
        return null;
      }

      return {
        code,
        rank,
        clickCount: score,
      };
    },

    async getUrlScore(code: string): Promise<UrlScoreResult | null> {
      const score = await leaderboardRepository.getScore(code);

      if (score === null) {
        return null;
      }

      return {
        code,
        clickCount: score,
      };
    },

    async getUrlsByMinScore(minScore: number): Promise<UrlsByScoreResult> {
      const codes = await leaderboardRepository.getCodesByMinScore(minScore);

      return {
        minScore,
        codes,
        count: codes.length,
      };
    },
  };
}
