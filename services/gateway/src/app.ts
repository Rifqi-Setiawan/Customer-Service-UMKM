import { existsSync } from 'node:fs';
import { join } from 'node:path';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { AppError, buildHealthReport, createHttpServer, type Logger } from '@toko/platform';
import type { FastifyInstance } from 'fastify';
import type { DependencyProbe } from './application/ports/dependency-probe.js';
import type { AuthService } from './application/auth-service.js';
import type { GatewayConfig } from './config.js';
import { registerBuyerRoutes } from './interface/http/buyer-routes.js';
import { registerHealthRoutes } from './interface/http/health-routes.js';
import { registerSellerRoutes } from './interface/http/seller-routes.js';
import { createUpstream } from './interface/http/upstream.js';

const CSP = [
  "default-src 'self'",
  "connect-src 'self'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "frame-ancestors 'none'",
].join('; ');

export function buildApp(options: {
  config: GatewayConfig;
  logger: Logger;
  auth: AuthService;
  probes: DependencyProbe[];
}): FastifyInstance {
  const { config } = options;
  const webRoot =
    config.WEB_ROOT && existsSync(join(config.WEB_ROOT, 'index.html'))
      ? config.WEB_ROOT
      : undefined;
  const app = createHttpServer({
    logger: options.logger,
    // Aplikasi satu halaman: rute selain /api jatuh ke index.html.
    notFoundFallback: (request, reply) =>
      webRoot && request.method === 'GET' && !request.url.startsWith('/api/')
        ? reply.sendFile('index.html')
        : undefined,
  });

  registerHealthRoutes(app, () =>
    buildHealthReport({
      service: 'gateway',
      version: config.APP_VERSION,
      probes: options.probes,
      timeoutMs: config.PROBE_TIMEOUT_MS,
    }),
  );

  void app.register(cookie, { secret: config.SESSION_SECRET });
  void app.register(rateLimit, {
    max: config.RATE_LIMIT_PER_MINUTE,
    timeWindow: '1 minute',
    allowList: (request) => !request.url.startsWith('/api/'),
    errorResponseBuilder: () =>
      new AppError('RATE_LIMITED', 'Terlalu banyak permintaan, tunggu sebentar', 429),
  });

  // Header khusus memaksa preflight CORS, jadi situs lain tidak bisa memicu aksi atas nama pengguna.
  app.addHook('onRequest', (request, _reply, done) => {
    const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
    if (
      mutating &&
      request.url.startsWith('/api/') &&
      request.headers['x-requested-with'] !== 'toko-kue'
    ) {
      done(new AppError('FORBIDDEN', 'Missing x-requested-with header', 403));
      return;
    }
    done();
  });
  app.addHook('onSend', (_request, reply, payload, done) => {
    void reply.header('content-security-policy', CSP);
    void reply.header('x-content-type-options', 'nosniff');
    done(null, payload);
  });

  const up = {
    catalog: createUpstream(config.CATALOG_URL, config.INTERNAL_TOKEN),
    order: createUpstream(config.ORDER_URL, config.INTERNAL_TOKEN),
    chat: createUpstream(config.CHAT_URL, config.INTERNAL_TOKEN),
  };
  void app.register((api, _options, done) => {
    registerBuyerRoutes(api, up, config.COOKIE_SECURE);
    registerSellerRoutes(api, up, options.auth, config.COOKIE_SECURE);
    done();
  });

  if (webRoot) void app.register(fastifyStatic, { root: webRoot, wildcard: false });

  return app;
}
