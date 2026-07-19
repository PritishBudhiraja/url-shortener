export type UrlCounterConsistency = {
  code: string;
  metaClickCount: number | null;
  leaderboardScore: number | null;
  inSync: boolean;
};

export type IncrementClickCountersResult = {
  metaClickCount: number;
  leaderboardScore: number;
};

export type DeleteUrlTransactionResult = {
  deleted: boolean;
};
