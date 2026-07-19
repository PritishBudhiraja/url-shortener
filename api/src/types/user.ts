export type UserUrlSetOperation = 'intersection' | 'union' | 'difference';

export type UserUrlsListResult = {
  userId: string;
  codes: string[];
  count: number;
  staleCount?: number | undefined;
};

export type UserUrlsListOptions = {
  activeOnly?: boolean | undefined;
};

export type StaleOwnershipCleanupResult = {
  usersScanned: number;
  membersChecked: number;
  staleMembersRemoved: number;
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
