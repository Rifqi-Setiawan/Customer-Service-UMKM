import { buildHealthReport, createHttpServer, type Logger } from '@toko/platform';
import type { FastifyInstance } from 'fastify';
import type { CatalogConfig } from './config.js';
import { registerHealthRoutes } from './interface/http/health-routes.js';

export function buildApp(options: { config: CatalogConfig; logger: Logger }): FastifyInstance {
  const app = createHttpServer({ logger: options.logger });

  registerHealthRoutes(app, () =>
    buildHealthReport({
      service: 'catalog',
      version: options.config.APP_VERSION,
      probes: [],
      timeoutMs: 1000,
    }),
  );

  return app;
}
