import type { UrlPipelineRepository } from '../repositories/url-pipeline-repository.js';
import type { BatchUrlExistsResult } from '../types/pipeline.js';

export type PipelineService = {
  batchUrlExists: (codes: string[]) => Promise<BatchUrlExistsResult>;
};

export type PipelineServiceDependencies = {
  urlPipelineRepository: UrlPipelineRepository;
};

export function createPipelineService(deps: PipelineServiceDependencies): PipelineService {
  const { urlPipelineRepository } = deps;

  return {
    async batchUrlExists(codes: string[]): Promise<BatchUrlExistsResult> {
      return urlPipelineRepository.batchUrlExists(codes);
    },
  };
}
