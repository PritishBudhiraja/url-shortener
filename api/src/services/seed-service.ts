import type { AppRedisClient } from '../redis/client.js';
import type { UrlService } from '../services/url-service.js';
import {
  DEMO_URLS_SET_KEY,
  DEMO_USERS,
  type SeedResult,
  type SeedStatusResult,
} from '../types/seed.js';

type DemoUrlTemplate = {
  url: string;
  isPrivate?: boolean;
  expiresInSeconds?: number;
  latitude?: number;
  longitude?: number;
};

const DEMO_URL_TEMPLATES: DemoUrlTemplate[] = [
  { url: 'https://github.com' },
  { url: 'https://redis.io', isPrivate: true },
  { url: 'https://fastify.dev', expiresInSeconds: 86_400 },
  { url: 'https://tanstack.com', latitude: 40.7128, longitude: -74.006 },
  { url: 'https://nodejs.org' },
];

const USER_AGENTS = [
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
];

const DEFAULT_USER_AGENT = USER_AGENTS[0] ?? 'Mozilla/5.0';

const REFERRERS = ['https://google.com', 'https://twitter.com', '', 'https://news.ycombinator.com'];

export type SeedServiceDependencies = {
  urlService: UrlService;
  getRedis: () => AppRedisClient;
  keyPrefix: string;
};

export type SeedService = {
  getStatus: () => Promise<SeedStatusResult>;
  seed: () => Promise<SeedResult>;
  clear: () => Promise<{ removed: number }>;
};

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function demoSetKey(keyPrefix: string): string {
  return `${keyPrefix}${DEMO_URLS_SET_KEY}`;
}

export function createSeedService(deps: SeedServiceDependencies): SeedService {
  const { urlService, getRedis, keyPrefix } = deps;
  const setKey = demoSetKey(keyPrefix);

  return {
    async getStatus(): Promise<SeedStatusResult> {
      const redis = getRedis();
      const urlCount = await redis.sCard(setKey);
      return {
        seeded: urlCount > 0,
        urlCount,
        users: [...DEMO_USERS],
      };
    },

    async seed(): Promise<SeedResult> {
      const redis = getRedis();
      const existingCount = await redis.sCard(setKey);
      if (existingCount > 0) {
        const status = await this.getStatus();
        return {
          users: DEMO_USERS.length,
          urls: status.urlCount,
          clicks: 0,
        };
      }

      let totalClicks = 0;
      let urlsCreated = 0;

      for (const user of DEMO_USERS) {
        for (const template of DEMO_URL_TEMPLATES) {
          const created = await urlService.createUrl({
            url: template.url,
            ownerId: user,
            isPrivate: template.isPrivate,
            expiresInSeconds: template.expiresInSeconds,
            latitude: template.latitude,
            longitude: template.longitude,
          });

          await redis.sAdd(setKey, created.code);
          urlsCreated += 1;

          const clickCount = randomInt(5, 25);
          for (let click = 0; click < clickCount; click += 1) {
            const userAgent =
              USER_AGENTS[randomInt(0, USER_AGENTS.length - 1)] ?? DEFAULT_USER_AGENT;
            const referrer = REFERRERS[randomInt(0, REFERRERS.length - 1)] ?? '';
            await urlService.resolveUrl(created.code, {
              ipAddress: `10.0.${randomInt(0, 255)}.${randomInt(1, 254)}`,
              userAgent,
              referrer,
            });
            totalClicks += 1;
          }
        }
      }

      return {
        users: DEMO_USERS.length,
        urls: urlsCreated,
        clicks: totalClicks,
      };
    },

    async clear(): Promise<{ removed: number }> {
      const redis = getRedis();
      const codes = await redis.sMembers(setKey);
      let removed = 0;

      for (const code of codes) {
        const result = await urlService.deleteUrl(code);
        if (result === 'deleted') {
          removed += 1;
        }
      }

      await redis.del(setKey);
      return { removed };
    },
  };
}
