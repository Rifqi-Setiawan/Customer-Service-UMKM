// Composition root: satu-satunya tempat dependensi nyata dirakit.
import { createLogger, createShutdown } from '@toko/platform';
import { buildApp } from './app.js';
import { loadCatalogConfig } from './config.js';

const config = loadCatalogConfig(process.env);
const logger = createLogger({ service: 'catalog', level: config.LOG_LEVEL });
const app = buildApp({ config, logger });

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
