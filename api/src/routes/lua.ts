import type { FastifyInstance } from 'fastify';
import type { LuaService } from '../services/lua-service.js';

export function registerLuaRoutes(app: FastifyInstance, luaService: LuaService): void {
  app.get('/lua/scripts', async () => {
    const scripts = await luaService.listLuaScripts();

    return {
      scripts,
      command: 'EVALSHA',
      note: 'node-redis registers scripts at connect; calls use SHA1 automatically',
    };
  });
}
