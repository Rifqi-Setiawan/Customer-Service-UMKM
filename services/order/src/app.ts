import { buildHealthReport, createHttpServer, type Logger, type Probe } from '@toko/platform';
import type { FastifyInstance } from 'fastify';
import type { OrderService } from './application/order-service.js';
import type { OrderConfig } from './config.js';
import { mapOrderError } from './interface/http/error-mapping.js';
import { registerHealthRoutes } from './interface/http/health-routes.js';
import { registerOrderRoutes } from './interface/http/order-routes.js';

export function buildApp(options: {
  config: OrderConfig;
  logger: Logger;
  orders: OrderService;
  probes: Probe[];
}): FastifyInstance {
  const app = createHttpServer({ logger: options.logger, mapError: mapOrderError });

  registerHealthRoutes(app, () =>
    buildHealthReport({
      service: 'order',
      version: options.config.APP_VERSION,
      probes: options.probes,
      timeoutMs: 1000,
    }),
  );
  registerOrderRoutes(app, options.orders, options.config.INTERNAL_TOKEN);

  return app;
}
