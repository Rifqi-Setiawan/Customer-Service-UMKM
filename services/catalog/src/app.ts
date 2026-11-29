import { buildHealthReport, createHttpServer, type Logger, type Probe } from '@toko/platform';
import type { FastifyInstance } from 'fastify';
import type { CatalogService } from './application/catalog-service.js';
import type { CatalogConfig } from './config.js';
import { registerCatalogRoutes } from './interface/http/catalog-routes.js';
import { mapDomainError } from './interface/http/error-mapping.js';
import { registerHealthRoutes } from './interface/http/health-routes.js';

export function buildApp(options: {
  config: CatalogConfig;
  logger: Logger;
  catalog: CatalogService;
  probes: Probe[];
}): FastifyInstance {
  const app = createHttpServer({ logger: options.logger, mapError: mapDomainError });

  registerHealthRoutes(app, () =>
    buildHealthReport({
      service: 'catalog',
      version: options.config.APP_VERSION,
      probes: options.probes,
      timeoutMs: 1000,
    }),
  );
  registerCatalogRoutes(app, options.catalog, options.config.INTERNAL_TOKEN);

  return app;
}
