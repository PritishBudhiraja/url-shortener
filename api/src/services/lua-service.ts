import type { UrlLuaRepository } from '../repositories/url-lua-repository.js';

export type LuaService = {
  listLuaScripts: () => Promise<Array<{ name: string; sha1: string }>>;
};

export type LuaServiceDependencies = {
  urlLuaRepository: UrlLuaRepository;
};

export function createLuaService(deps: LuaServiceDependencies): LuaService {
  const { urlLuaRepository } = deps;

  return {
    async listLuaScripts(): Promise<Array<{ name: string; sha1: string }>> {
      return urlLuaRepository.listRegisteredScripts();
    },
  };
}
