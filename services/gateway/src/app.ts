import { existsSync } from 'node:fs';
import { join } from 'node:path';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import {
  AppError,
  buildHealthReport,
  createHttpServer,
  trackOpenStreams,
  type Logger,
} from '@toko/platform';
import type { FastifyInstance } from 'fastify';
import type { DependencyProbe } from './application/ports/dependency-probe.js';
import type { AuthService } from './application/auth-service.js';
import type { GatewayConfig } from './config.js';
import { buyerIdOf, registerBuyerRoutes } from './interface/http/buyer-routes.js';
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
    // Hanya Caddy yang bisa menjangkau port gateway (127.0.0.1); di dalam container ia tampak
    // sebagai alamat jaringan privat Docker.
    trustedProxies: 'loopback,uniquelocal',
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
    whatsapp: config.WHATSAPP_URL
      ? createUpstream(config.WHATSAPP_URL, config.INTERNAL_TOKEN)
      : null,
  };
  const track = trackOpenStreams(app);
  // Halaman web memberi cookie pembeli lebih dulu, supaya panggilan API paralel saat halaman dimuat
  // tidak masing-masing membuat identitas baru.
  app.addHook('onRequest', (request, reply, done) => {
    if (
      request.method === 'GET' &&
      !request.url.startsWith('/api/') &&
      !request.url.startsWith('/health')
    ) {
      buyerIdOf(request, reply, config.COOKIE_SECURE);
    }
    done();
  });
  void app.register((api, _options, done) => {
    registerBuyerRoutes(api, up, config.COOKIE_SECURE, track);
    registerSellerRoutes(api, up, options.auth, config.COOKIE_SECURE, track);
    done();
  });
  if (webRoot) void app.register(fastifyStatic, { root: webRoot, wildcard: false });

  return app;
}
