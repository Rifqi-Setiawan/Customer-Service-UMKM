import { buildHealthReport, createHttpServer, type Logger, type Probe } from '@toko/platform';
import type { FastifyInstance } from 'fastify';
import type { WhatsAppConfig } from './config.js';
import { registerHealthRoutes } from './interface/http/health-routes.js';
import { registerWhatsAppRoutes, type Link } from './interface/http/whatsapp-routes.js';

export function buildApp(options: {
  config: WhatsAppConfig;
  logger: Logger;
  link: Link;
  probes: Probe[];
}): FastifyInstance {
  const app = createHttpServer({ logger: options.logger });
  registerHealthRoutes(app, () =>
    buildHealthReport({
      service: 'whatsapp',
      version: options.config.APP_VERSION,
      probes: options.probes,
      timeoutMs: 1000,
    }),
  );
  registerWhatsAppRoutes(app, options.link, options.config.INTERNAL_TOKEN);
  return app;
}
