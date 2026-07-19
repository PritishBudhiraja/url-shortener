export type UserUrlSetOperation = 'intersection' | 'union' | 'difference';

export type UserUrlsListResult = {
  userId: string;
  codes: string[];
  count: number;
  staleCount?: number;
};

export type UserUrlOwnershipResult = {
  userId: string;
  code: string;
  owned: boolean;
};

export type UserUrlSetCompareResult = {
  userId: string;
  otherUserId: string;
  operation: UserUrlSetOperation;
  codes: string[];
  count: number;
};
