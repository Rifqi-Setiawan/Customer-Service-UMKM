import { buildHealthReport, createHttpServer, type Logger, type Probe } from '@toko/platform';
import type { FastifyInstance } from 'fastify';
import type { Assistant } from './application/assistant.js';
import type { AiConfig } from './config.js';
import { registerHealthRoutes } from './interface/http/health-routes.js';
import { registerReplyRoutes } from './interface/http/reply-routes.js';

export function buildApp(options: {
  config: AiConfig;
  logger: Logger;
  assistant: Assistant | undefined;
  probes: Probe[];
}): FastifyInstance {
  const app = createHttpServer({ logger: options.logger });
  registerHealthRoutes(app, () =>
    buildHealthReport({
      service: 'ai',
      version: options.config.APP_VERSION,
      probes: options.probes,
      timeoutMs: 1000,
    }),
  );
  registerReplyRoutes(app, options.assistant, options.config.INTERNAL_TOKEN, options.logger);
  return app;
}
