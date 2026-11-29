// Composition root: satu-satunya tempat dependensi nyata dirakit.
import { createLogger, createPool, createShutdown, pingDatabase } from '@toko/platform';
import { buildApp } from './app.js';
import { createCatalogService } from './application/catalog-service.js';
import { loadCatalogConfig } from './config.js';
import { postgresCatalogRepository } from './infrastructure/db/postgres-catalog-repository.js';

const config = loadCatalogConfig(process.env);
const logger = createLogger({ service: 'catalog', level: config.LOG_LEVEL });
const pool = createPool(config.DATABASE_URL);
pool.on('error', (error) => {
  logger.error({ err: error }, 'idle database connection failed');
});
const catalog = createCatalogService({
  repository: postgresCatalogRepository(pool),
  clock: () => new Date(),
});
const app = buildApp({
  config,
  logger,
  catalog,
  probes: [{ name: 'database', check: () => pingDatabase(pool) }],
});

const shutdown = createShutdown({
  closers: [() => app.close(), () => pool.end()],
  timeoutMs: 10_000,
  logger,
  exit: (code) => process.exit(code),
});
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => void shutdown(signal));
}

await app.listen({ port: config.PORT, host: '0.0.0.0' });
