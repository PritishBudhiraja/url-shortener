import type { UrlPipelineRepository } from '../repositories/url-pipeline-repository.js';
import type { UserUrlsRepository } from '../repositories/user-urls-repository.js';
import type {
  UserUrlSetCompareResult,
  UserUrlSetOperation,
  UserUrlsListOptions,
  UserUrlsListResult,
} from '../types/user.js';

export type UserService = {
  listUserUrls: (userId: string, options?: UserUrlsListOptions) => Promise<UserUrlsListResult>;
  checkUserOwnership: (userId: string, code: string) => Promise<boolean>;
  compareUserUrlSets: (
    userId: string,
    otherUserId: string,
    operation: UserUrlSetOperation,
  ) => Promise<UserUrlSetCompareResult>;
};

export type UserServiceDependencies = {
  userUrlsRepository: UserUrlsRepository;
  urlPipelineRepository: UrlPipelineRepository;
};

export function createUserService(deps: UserServiceDependencies): UserService {
  const { userUrlsRepository, urlPipelineRepository } = deps;

  return {
    async listUserUrls(userId: string, options?: UserUrlsListOptions): Promise<UserUrlsListResult> {
      const allCodes = await userUrlsRepository.listUrls(userId);
      allCodes.sort();

      if (options?.activeOnly !== true) {
        return {
          userId,
          codes: allCodes,
          count: allCodes.length,
        };
      }

      const activeCodes: string[] = [];
      const existence = await urlPipelineRepository.batchUrlExists(allCodes);

      for (let index = 0; index < allCodes.length; index += 1) {
        const code = allCodes[index];
        const exists = existence.exists[index];

        if (code !== undefined && exists === true) {
          activeCodes.push(code);
        }
      }

      return {
        userId,
        codes: activeCodes,
        count: activeCodes.length,
        staleCount: allCodes.length - activeCodes.length,
      };
    },

    async checkUserOwnership(userId: string, code: string): Promise<boolean> {
      return userUrlsRepository.isMember(userId, code);
    },

    async compareUserUrlSets(
      userId: string,
      otherUserId: string,
      operation: UserUrlSetOperation,
    ): Promise<UserUrlSetCompareResult> {
      const codes = await userUrlsRepository.compareUsers(userId, otherUserId, operation);
      codes.sort();

      return {
        userId,
        otherUserId,
        operation,
        codes,
        count: codes.length,
      };
    },
  };
}
