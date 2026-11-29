import { createLogger } from '@toko/platform';
import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { ChatService } from '../src/application/chat-service.js';
import { loadChatConfig } from '../src/config.js';
import { createLiveHub } from '../src/infrastructure/live-hub.js';

const TOKEN = 'internal-token-for-tests';
const hub = createLiveHub();
const app = buildApp({
  config: loadChatConfig({
    DATABASE_URL: 'postgres://u:p@localhost:5432/chat',
    NATS_URL: 'nats://localhost:4222',
    AI_URL: 'http://ai:3000',
    INTERNAL_TOKEN: TOKEN,
  }),
  logger: createLogger({ service: 'chat', level: 'silent' }),
  chat: {
    open: () =>
      Promise.resolve({
        conversation: { id: 'c-1', buyerId: 'b', mode: 'bot', updatedAt: new Date() },
        messages: [],
      }),
  } as unknown as ChatService,
  hub,
  probes: [],
});
afterAll(() => app.close());

describe('GET /events', () => {
  it('opens the stream at once, before any message exists', async () => {
    const address = await app.listen({ port: 0, host: '127.0.0.1' });
    const controller = new AbortController();
    const started = Date.now();
    const response = await fetch(`${address}/events`, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(1000)]),
      headers: { 'x-internal-token': TOKEN, 'x-buyer-id': 'buyer-0000-0001' },
    });
    expect(response.headers.get('content-type')).toBe('text/event-stream');
    expect(Date.now() - started).toBeLessThan(500);
    controller.abort();
  });
});
