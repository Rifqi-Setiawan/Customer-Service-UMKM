import { buildHealthReport, createHttpServer, type Logger, type Probe } from '@toko/platform';
import type { FastifyInstance } from 'fastify';
import type { ChatService } from './application/chat-service.js';
import type { ChatConfig } from './config.js';
import type { LiveHub } from './infrastructure/live-hub.js';
import { registerChatRoutes } from './interface/http/chat-routes.js';
import { mapChatError } from './interface/http/error-mapping.js';
import { registerHealthRoutes } from './interface/http/health-routes.js';

export function buildApp(options: {
  config: ChatConfig;
  logger: Logger;
  chat: ChatService;
  hub: LiveHub;
  probes: Probe[];
}): FastifyInstance {
  const app = createHttpServer({ logger: options.logger, mapError: mapChatError });
  registerHealthRoutes(app, () =>
    buildHealthReport({
      service: 'chat',
      version: options.config.APP_VERSION,
      probes: options.probes,
      timeoutMs: 1000,
    }),
  );
  registerChatRoutes(app, options.chat, options.hub, options.config.INTERNAL_TOKEN);
  return app;
}
