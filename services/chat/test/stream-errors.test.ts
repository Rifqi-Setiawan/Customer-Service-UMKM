import { sendChunkSchema } from '@toko/contracts';
import { createLogger } from '@toko/platform';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { ChatService } from '../src/application/chat-service.js';
import { loadChatConfig } from '../src/config.js';
import { createLiveHub } from '../src/infrastructure/live-hub.js';

const TOKEN = 'internal-token-for-tests';
const headers = { 'x-internal-token': TOKEN, 'x-buyer-id': 'buyer-0000-0001' };
const config = loadChatConfig({
  DATABASE_URL: 'postgres://u:p@localhost:5432/chat',
  NATS_URL: 'nats://localhost:4222',
  AI_URL: 'http://ai:3000',
  INTERNAL_TOKEN: TOKEN,
});
const build = (chat: Partial<ChatService>) =>
  buildApp({
    config,
    logger: createLogger({ service: 'chat', level: 'silent' }),
    chat: chat as ChatService,
    hub: createLiveHub(),
    probes: [],
  });

describe('chat streams', () => {
  it('ends the reply stream with an error chunk when saving the answer fails', async () => {
    const app = build({
      send: (_buyer, _text, onDelta, onBuyerMessage) => {
        onBuyerMessage?.({
          id: '00000000-0000-4000-8000-000000000001',
          conversationId: '00000000-0000-4000-8000-000000000002',
          role: 'buyer',
          content: 'halo',
          draftOrderId: null,
          createdAt: new Date().toISOString(),
        });
        onDelta('Ha');
        return Promise.reject(new Error('database went away'));
      },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/messages',
      headers,
      payload: { text: 'halo' },
    });
    const chunks = res.payload
      .trim()
      .split('\n')
      .map((l) => sendChunkSchema.parse(JSON.parse(l)));
    expect(chunks.map((c) => c.type)).toEqual(['message', 'delta', 'error', 'done']);
    await app.close();
  });

  it('does not wait for open live connections when shutting down', async () => {
    const app = build({
      open: () =>
        Promise.resolve({
          conversation: { id: 'c-1', buyerId: 'b', mode: 'bot' as const, updatedAt: new Date() },
          messages: [],
        }),
    });
    const address = await app.listen({ port: 0, host: '127.0.0.1' });
    const res = await fetch(`${address}/events`, { headers });
    expect(res.status).toBe(200);
    const started = Date.now();
    await app.close();
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
