// Composition root: satu-satunya tempat dependensi nyata dirakit.
import { fileURLToPath } from 'node:url';
import {
  createLogger,
  createPool,
  createShutdown,
  migrate,
  pingDatabase,
  startPoller,
} from '@toko/platform';
import { buildApp } from './app.js';
import { createAuthService } from './application/auth-service.js';
import { loadGatewayConfig } from './config.js';
import { argon2Hasher } from './infrastructure/argon2-hasher.js';
import { httpDependencyProbe } from './infrastructure/http-dependency-probe.js';
import { postgresSellerRepository } from './infrastructure/postgres-seller-repository.js';

const config = loadGatewayConfig(process.env);
const logger = createLogger({ service: 'gateway', level: config.LOG_LEVEL });
const pool = createPool(config.DATABASE_URL);
pool.on('error', (error) => {
  logger.error({ err: error }, 'idle database connection failed');
});
// Skema gateway kecil dan hanya miliknya, jadi dimigrasi saat start (advisory lock aman).
await migrate(pool, fileURLToPath(new URL('../migrations', import.meta.url)));
const auth = createAuthService({
  repository: postgresSellerRepository(pool),
  hasher: argon2Hasher,
  clock: () => new Date(),
});
const ownerReady = await auth.ensureAccounts({
  ownerUsername: config.OWNER_USERNAME,
  ownerPassword: config.OWNER_PASSWORD,
});
if (!ownerReady)
  logger.warn('OWNER_USERNAME/OWNER_PASSWORD (12+ chars) not set: only the demo seller exists');

const app = buildApp({
  config,
  logger,
  auth,
  probes: [
    httpDependencyProbe('catalog', config.CATALOG_URL),
    httpDependencyProbe('order', config.ORDER_URL),
    httpDependencyProbe('chat', config.CHAT_URL),
    { name: 'database', check: () => pingDatabase(pool) },
  ],
});
const cleanup = startPoller({
  name: 'sessions',
  intervalMs: 3_600_000,
  logger,
  work: () => auth.cleanup(),
});

const shutdown = createShutdown({
  closers: [() => app.close(), () => cleanup.stop(), () => pool.end()],
  timeoutMs: 10_000,
  logger,
  exit: (code) => process.exit(code),
});
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => void shutdown(signal));
}

await app.listen({ port: config.PORT, host: '0.0.0.0' });
