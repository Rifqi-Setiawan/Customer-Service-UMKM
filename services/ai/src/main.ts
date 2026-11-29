// Composition root: satu-satunya tempat dependensi nyata dirakit.
import {
  connectBus,
  createLogger,
  createPool,
  createShutdown,
  pingDatabase,
  startPoller,
} from '@toko/platform';
import { buildApp } from './app.js';
import { createAssistant } from './application/assistant.js';
import { createKnowledgeService } from './application/knowledge-service.js';
import { loadAiConfig } from './config.js';
import { guardedLlmClient } from './infrastructure/guarded-llm-client.js';
import { hashingEmbedding } from './infrastructure/hashing-embedding.js';
import { httpShopGateway } from './infrastructure/http-shop-gateway.js';
import { openAiLlmClient } from './infrastructure/openai-llm-client.js';
import { postgresKnowledgeRepository } from './infrastructure/postgres-knowledge-repository.js';
import { postgresUsageMeter } from './infrastructure/postgres-usage-meter.js';
import { handleProductEvent, PRODUCT_EVENTS } from './interface/events/product-events.js';

const config = loadAiConfig(process.env);
const logger = createLogger({ service: 'ai', level: config.LOG_LEVEL });
const pool = createPool(config.DATABASE_URL);
pool.on('error', (error) => {
  logger.error({ err: error }, 'idle database connection failed');
});
const shop = httpShopGateway({
  catalogUrl: config.CATALOG_URL,
  orderUrl: config.ORDER_URL,
  token: config.INTERNAL_TOKEN,
  timeoutMs: 5000,
});
const knowledge = createKnowledgeService({
  repository: postgresKnowledgeRepository(pool),
  embedding: hashingEmbedding,
});

const { LLM_BASE_URL, LLM_API_KEY, LLM_MODEL } = config;
const assistant =
  LLM_BASE_URL && LLM_API_KEY && LLM_MODEL
    ? createAssistant({
        llm: guardedLlmClient(
          openAiLlmClient({
            baseUrl: LLM_BASE_URL,
            apiKey: LLM_API_KEY,
            model: LLM_MODEL,
            timeoutMs: config.LLM_TIMEOUT_MS,
          }),
        ),
        shop,
        knowledge,
        usage: postgresUsageMeter(pool, () => new Date()),
        dailyTokenLimit: config.LLM_DAILY_TOKEN_LIMIT,
        clock: () => new Date(),
      })
    : undefined;
if (!assistant) logger.warn('LLM_* not set: every chat will be handed to the seller');

const bus = await connectBus({ url: config.NATS_URL, logger });
await bus.subscribe('ai-products', PRODUCT_EVENTS, (event) => handleProductEvent(knowledge, event));

// Basis pengetahuan diisi ulang saat start; event menjaga produk tetap terbaru setelahnya.
let synced = false;
const sync = startPoller({
  name: 'knowledge-sync',
  intervalMs: 2000,
  logger,
  async work() {
    if (synced) return;
    await knowledge.indexStorePolicy();
    for (const product of await shop.products()) await knowledge.indexProduct(product);
    synced = true;
    logger.info('knowledge base synced');
  },
});

const app = buildApp({
  config,
  logger,
  assistant,
  probes: [{ name: 'database', check: () => pingDatabase(pool) }],
});

const shutdown = createShutdown({
  closers: [() => app.close(), () => sync.stop(), () => bus.close(), () => pool.end()],
  timeoutMs: 10_000,
  logger,
  exit: (code) => process.exit(code),
});
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => void shutdown(signal));
}

await app.listen({ port: config.PORT, host: '0.0.0.0' });
