export type SeedStatusResult = {
  seeded: boolean;
  urlCount: number;
  users: string[];
};

export type SeedResult = {
  users: number;
  urls: number;
  clicks: number;
};

export const DEMO_USERS = ['demo-alice', 'demo-bob', 'demo-charlie'] as const;
export const DEMO_URLS_SET_KEY = 'demo:urls';
