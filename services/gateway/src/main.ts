// Composition root: satu-satunya tempat dependensi nyata dirakit.
import { createLogger, createShutdown } from '@toko/platform';
import { buildApp } from './app.js';
import { loadGatewayConfig } from './config.js';
import { httpDependencyProbe } from './infrastructure/http-dependency-probe.js';

const config = loadGatewayConfig(process.env);
const logger = createLogger({ service: 'gateway', level: config.LOG_LEVEL });
const app = buildApp({
  config,
  logger,
  probes: [httpDependencyProbe('catalog', config.CATALOG_URL)],
});

const shutdown = createShutdown({
  closers: [() => app.close()],
  timeoutMs: 10_000,
  logger,
  exit: (code) => process.exit(code),
});
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => void shutdown(signal));
}

await app.listen({ port: config.PORT, host: '0.0.0.0' });
