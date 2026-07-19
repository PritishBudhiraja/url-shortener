import path from 'node:path';
import { fileURLToPath } from 'node:url';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { FastifyInstance } from 'fastify';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const openApiSpecPath = path.join(currentDirectory, '../../docs/openapi.yaml');

export async function registerSwagger(app: FastifyInstance): Promise<void> {
  await app.register(swagger, {
    mode: 'static',
    specification: {
      path: openApiSpecPath,
      baseDir: path.dirname(openApiSpecPath),
    },
  });

  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: true,
    },
    staticCSP: true,
  });
}
