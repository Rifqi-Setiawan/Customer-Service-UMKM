import { fileURLToPath } from 'node:url';
import { sendChunkSchema } from '@toko/contracts';
import { createLogger, migrate } from '@toko/platform';
import { createTestDatabase, type TestDatabase } from '@toko/platform/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createChatService } from '../src/application/chat-service.js';
import { loadChatConfig } from '../src/config.js';
import { createLiveHub } from '../src/infrastructure/live-hub.js';
import { postgresChatRepository } from '../src/infrastructure/postgres-chat-repository.js';

const TOKEN = 'internal-token-for-tests';
const headers = { 'x-internal-token': TOKEN, 'x-buyer-id': 'buyer-0000-0001' };
let db: TestDatabase;
let app: ReturnType<typeof buildApp>;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool, fileURLToPath(new URL('../migrations', import.meta.url)));
  const hub = createLiveHub();
  const chat = createChatService({
    repository: postgresChatRepository(db.pool),
    assistant: {
      reply: (_request, onDelta) => {
        onDelta('Ha');
        onDelta('lo');
        return Promise.resolve({
          text: 'Halo',
          handoff: false,
          draftOrderId: null,
          degraded: false,
        });
      },
    },
    live: hub,
    clock: () => new Date(),
  });
  app = buildApp({
    config: loadChatConfig({
      DATABASE_URL: db.url,
      NATS_URL: 'nats://localhost:4222',
      AI_URL: 'http://ai:3000',
      INTERNAL_TOKEN: TOKEN,
    }),
    logger: createLogger({ service: 'chat', level: 'silent' }),
    chat,
    hub,
    probes: [],
  });
});
afterAll(async () => {
  await app.close();
  await db.drop();
});

describe('chat HTTP', () => {
  it('streams the saved question, the answer as it is written, and the saved answer', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/messages',
      headers,
      payload: { text: 'halo' },
    });
    const chunks = res.payload
      .trim()
      .split('\n')
      .map((line) => sendChunkSchema.parse(JSON.parse(line)));
    expect(chunks.map((c) => (c.type === 'message' ? c.message.role : c.type))).toEqual([
      'buyer',
      'delta',
      'delta',
      'bot',
      'done',
    ]);
  });

  it('returns the conversation for this buyer only', async () => {
    const mine = await app.inject({ url: '/conversation', headers });
    expect(mine.json<{ messages: unknown[] }>().messages).toHaveLength(2);
    const other = await app.inject({
      url: '/conversation',
      headers: { ...headers, 'x-buyer-id': 'buyer-0000-0002' },
    });
    expect(other.json<{ messages: unknown[] }>().messages).toHaveLength(0);
  });

  it('rejects empty and oversized messages', async () => {
    for (const text of ['   ', 'x'.repeat(1001)]) {
      const res = await app.inject({
        method: 'POST',
        url: '/messages',
        headers,
        payload: { text },
      });
      expect(res.statusCode).toBe(400);
    }
  });

  it('requires the internal token and a buyer id', async () => {
    expect((await app.inject('/conversation')).statusCode).toBe(401);
    const res = await app.inject({ url: '/conversation', headers: { 'x-internal-token': TOKEN } });
    expect(res.statusCode).toBe(400);
  });
});
