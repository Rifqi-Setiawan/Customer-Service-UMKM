// Composition root: satu-satunya tempat dependensi nyata dirakit.
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { connectBus, createLogger, createShutdown } from '@toko/platform';
import { buildApp } from './app.js';
import { createWhatsAppService } from './application/whatsapp-service.js';
import { loadWhatsAppConfig } from './config.js';
import { BaileysTransport } from './infrastructure/baileys-transport.js';
import { fileContactStore } from './infrastructure/file-contact-store.js';
import { httpChatGateway, httpOrderGateway } from './infrastructure/http-gateways.js';
import { CHAT_EVENTS, onChatEvent } from './interface/events/chat-events.js';

// libsignal (dipakai Baileys) menulis ke console langsung, termasuk detail sesi enkripsi.
// Log aplikasi sendiri lewat pino, jadi console dibungkam seluruhnya.
for (const method of ['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir'] as const) {
  console[method] = () => undefined;
}

const config = loadWhatsAppConfig(process.env);
const logger = createLogger({ service: 'whatsapp', level: config.LOG_LEVEL });
const contacts = fileContactStore(join(config.STATE_DIR, 'contacts.json'));

// Pesan baru diterima setelah restore() di akhir berkas, jadi service sudah ada saat dipanggil.
const transport = new BaileysTransport({
  dir: config.STATE_DIR,
  logger,
  onMessage: (chatId, text) => service.onIncoming(chatId, text),
});
const service = createWhatsAppService({
  messenger: transport,
  chat: httpChatGateway(config.CHAT_URL, config.INTERNAL_TOKEN),
  orders: httpOrderGateway(config.ORDER_URL, config.INTERNAL_TOKEN),
  contacts,
  newBuyerId: () => randomBytes(12).toString('base64url'),
});

const bus = await connectBus({ url: config.NATS_URL, logger, retryDelayMs: 5000 });
await bus.subscribe('whatsapp-chat', CHAT_EVENTS, onChatEvent(service));

const app = buildApp({
  config,
  logger,
  link: transport,
  // Belum tertaut ke WhatsApp bukan berarti service tidak sehat; yang dicek hanya bus event.
  probes: [
    {
      name: 'nats',
      check: () =>
        bus.connected() ? Promise.resolve() : Promise.reject(new Error('nats disconnected')),
    },
  ],
});

const shutdown = createShutdown({
  closers: [
    () => app.close(),
    () => {
      transport.stop();
      return Promise.resolve();
    },
    () => bus.close(),
  ],
  timeoutMs: 10_000,
  logger,
  exit: (code) => process.exit(code),
});
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => void shutdown(signal));
}

await app.listen({ port: config.PORT, host: '0.0.0.0' });
await transport.restore().catch((error: unknown) => {
  logger.error({ err: error }, 'could not restore whatsapp session');
});
