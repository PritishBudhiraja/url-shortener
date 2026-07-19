import type { RateLimitRepository } from '../repositories/rate-limit-repository.js';
import type { RateLimitResult, RateLimitScope } from '../types/rate-limit.js';

export type RateLimitService = {
  consumeRateLimit: (scope: RateLimitScope, clientIp: string) => Promise<RateLimitResult>;
  peekRateLimit: (scope: RateLimitScope, clientIp: string) => Promise<RateLimitResult>;
};

export type RateLimitServiceDependencies = {
  rateLimitRepository: RateLimitRepository;
};

export function createRateLimitService(deps: RateLimitServiceDependencies): RateLimitService {
  const { rateLimitRepository } = deps;

  return {
    async consumeRateLimit(scope: RateLimitScope, clientIp: string): Promise<RateLimitResult> {
      return rateLimitRepository.consume(scope, clientIp);
    },

    async peekRateLimit(scope: RateLimitScope, clientIp: string): Promise<RateLimitResult> {
      return rateLimitRepository.peek(scope, clientIp);
    },
  };
}
