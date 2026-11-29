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
import { createOrderService } from './application/order-service.js';
import { loadOrderConfig } from './config.js';
import { httpCatalogGateway } from './infrastructure/http-catalog-gateway.js';
import { postgresOrderRepository } from './infrastructure/postgres-order-repository.js';

const config = loadOrderConfig(process.env);
const logger = createLogger({ service: 'order', level: config.LOG_LEVEL });
const pool = createPool(config.DATABASE_URL);
pool.on('error', (error) => {
  logger.error({ err: error }, 'idle database connection failed');
});
const bus = await connectBus({ url: config.NATS_URL, logger });
const orders = createOrderService({
  repository: postgresOrderRepository(pool),
  catalog: httpCatalogGateway({
    baseUrl: config.CATALOG_URL,
    token: config.INTERNAL_TOKEN,
    timeoutMs: 2000,
  }),
  clock: () => new Date(),
  onJobError: (orderId, error) => {
    logger.error({ err: error, orderId }, 'order job failed for one order');
  },
});
const app = buildApp({
  config,
  logger,
  orders,
  probes: [{ name: 'database', check: () => pingDatabase(pool) }],
});

const pollers = [
  startPoller({
    name: 'outbox',
    intervalMs: 500,
    logger,
    work: () => relayOutbox(pool, (event) => bus.publish(event)),
  }),
  startPoller({
    name: 'recover-reservations',
    intervalMs: 5000,
    logger,
    work: () => orders.recoverReservations(),
  }),
  startPoller({ name: 'expire', intervalMs: 15_000, logger, work: () => orders.expireDue() }),
  startPoller({ name: 'retention', intervalMs: 3_600_000, logger, work: () => orders.purgeOld() }),
];

const shutdown = createShutdown({
  closers: [
    () => app.close(),
    () => Promise.all(pollers.map((poller) => poller.stop())),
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
