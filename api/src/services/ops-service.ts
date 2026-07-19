import type { OpsRepository } from '../repositories/ops-repository.js';
import type { KeyspaceSummary, ReadinessResult, RedisInfoSummary } from '../types/ops.js';

export type OpsService = {
  getReadiness: () => Promise<ReadinessResult>;
  getRedisInfoSummary: () => Promise<RedisInfoSummary>;
  getKeyspaceSummary: (prefix?: string | undefined) => Promise<KeyspaceSummary>;
};

export type OpsServiceDependencies = {
  opsRepository: OpsRepository;
};

export function createOpsService(deps: OpsServiceDependencies): OpsService {
  const { opsRepository } = deps;

  return {
    async getReadiness(): Promise<ReadinessResult> {
      return opsRepository.getReadiness();
    },

    async getRedisInfoSummary(): Promise<RedisInfoSummary> {
      return opsRepository.getRedisInfoSummary();
    },

    async getKeyspaceSummary(prefix?: string): Promise<KeyspaceSummary> {
      return opsRepository.getKeyspaceSummary(prefix ?? '');
    },
  };
}
