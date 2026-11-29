// Composition root: satu-satunya tempat dependensi nyata dirakit.
import {
  connectBus,
  createLogger,
  createPool,
  createShutdown,
  pingDatabase,
  relayOutbox,
  startPoller,
} from '@toko/platform';
import { buildApp } from './app.js';
import { createCatalogService } from './application/catalog-service.js';
import { loadCatalogConfig } from './config.js';
import { postgresCatalogRepository } from './infrastructure/db/postgres-catalog-repository.js';
import { restockDemo } from './infrastructure/seed.js';
import { handleOrderEvent, ORDER_EVENTS } from './interface/events/order-events.js';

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
const bus = await connectBus({ url: config.NATS_URL, logger });
await bus.subscribe('catalog-orders', ORDER_EVENTS, (event) => handleOrderEvent(catalog, event));
const outbox = startPoller({
  name: 'outbox',
  intervalMs: 500,
  logger,
  work: () => relayOutbox(pool, (event) => bus.publish(event)),
});
// Demo: stok produk siap diisi ulang sekali per hari (jam 03.00 WIB atau saat start).
let restockedOn = '';
const restock = startPoller({
  name: 'demo-restock',
  intervalMs: 600_000,
  logger,
  async work() {
    const jakarta = new Date(Date.now() + 7 * 3_600_000);
    const day = jakarta.toISOString().slice(0, 10);
    if (config.SEED_DEMO !== 'true' || day === restockedOn || jakarta.getUTCHours() < 3) return;
    await restockDemo(catalog);
    restockedOn = day;
  },
});
const app = buildApp({
  config,
  logger,
  catalog,
  probes: [{ name: 'database', check: () => pingDatabase(pool) }],
});

const shutdown = createShutdown({
  closers: [
    () => app.close(),
    () => restock.stop(),
    () => outbox.stop(),
    () => bus.close(),
    () => pool.end(),
  ],
  timeoutMs: 10_000,
  logger,
  exit: (code) => process.exit(code),
});
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => void shutdown(signal));
}

await app.listen({ port: config.PORT, host: '0.0.0.0' });
