import { buildHealthReport, createHttpServer, type Logger } from '@toko/platform';
import type { FastifyInstance } from 'fastify';
import type { DependencyProbe } from './application/ports/dependency-probe.js';
import type { GatewayConfig } from './config.js';
import { registerHealthRoutes } from './interface/http/health-routes.js';

export function buildApp(options: {
  config: GatewayConfig;
  logger: Logger;
  probes: DependencyProbe[];
}): FastifyInstance {
  const app = createHttpServer({ logger: options.logger });

  registerHealthRoutes(app, () =>
    buildHealthReport({
      service: 'gateway',
      version: options.config.APP_VERSION,
      probes: options.probes,
      timeoutMs: options.config.PROBE_TIMEOUT_MS,
    }),
  );

  return app;
}
