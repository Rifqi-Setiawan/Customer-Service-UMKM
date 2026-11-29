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
import { createChatService } from './application/chat-service.js';
import { loadChatConfig } from './config.js';
import { httpAssistantGateway } from './infrastructure/http-assistant-gateway.js';
import { createLiveHub } from './infrastructure/live-hub.js';
import { postgresChatRepository } from './infrastructure/postgres-chat-repository.js';
import { ORDER_EVENTS } from './interface/events/order-events.js';

const config = loadChatConfig(process.env);
const logger = createLogger({ service: 'chat', level: config.LOG_LEVEL });
const pool = createPool(config.DATABASE_URL);
pool.on('error', (error) => {
  logger.error({ err: error }, 'idle database connection failed');
});
const hub = createLiveHub();
const chat = createChatService({
  repository: postgresChatRepository(pool),
  assistant: httpAssistantGateway({
    baseUrl: config.AI_URL,
    token: config.INTERNAL_TOKEN,
    timeoutMs: 120_000,
  }),
  live: hub,
  clock: () => new Date(),
});
const bus = await connectBus({ url: config.NATS_URL, logger });
await bus.subscribe('chat-orders', ORDER_EVENTS, (event) => chat.onOrderEvent(event));
const outbox = startPoller({
  name: 'outbox',
  intervalMs: 500,
  logger,
  work: () => relayOutbox(pool, (event) => bus.publish(event)),
});
const retention = startPoller({
  name: 'retention',
  intervalMs: 3_600_000,
  logger,
  work: () => chat.purgeIdle(),
});
const app = buildApp({
  config,
  logger,
  chat,
  hub,
  probes: [{ name: 'database', check: () => pingDatabase(pool) }],
});

const shutdown = createShutdown({
  closers: [
    () => app.close(),
    () => retention.stop(),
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
