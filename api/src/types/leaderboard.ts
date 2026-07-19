export type LeaderboardEntry = {
  rank: number;
  code: string;
  clickCount: number;
};

export type TopUrlsResult = {
  entries: LeaderboardEntry[];
  count: number;
};

export type UrlRankResult = {
  code: string;
  rank: number;
  clickCount: number;
};

export type UrlScoreResult = {
  code: string;
  clickCount: number;
};

export type UrlsByScoreResult = {
  minScore: number;
  codes: string[];
  count: number;
};
