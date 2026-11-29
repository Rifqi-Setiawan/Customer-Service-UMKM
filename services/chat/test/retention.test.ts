import { fileURLToPath } from 'node:url';
import { migrate } from '@toko/platform';
import { createTestDatabase, type TestDatabase } from '@toko/platform/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createChatService } from '../src/application/chat-service.js';
import { postgresChatRepository } from '../src/infrastructure/postgres-chat-repository.js';

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool, fileURLToPath(new URL('../migrations', import.meta.url)));
});
afterAll(() => db.drop());

describe('demo retention', () => {
  it('forgets conversations idle for three days', async () => {
    let now = new Date('2026-11-01T03:00:00Z');
    const chat = createChatService({
      repository: postgresChatRepository(db.pool),
      assistant: {
        reply: () =>
          Promise.resolve({ text: 'ok', handoff: false, draftOrderId: null, degraded: false }),
      },
      live: { publish: () => undefined },
      clock: () => now,
    });
    await chat.send('buyer-old-000001', 'halo', () => undefined);
    now = new Date('2026-11-03T03:00:00Z');
    await chat.send('buyer-new-000001', 'halo', () => undefined);
    now = new Date('2026-11-04T04:00:00Z');
    await expect(chat.purgeIdle()).resolves.toBe(1);
    expect((await chat.open('buyer-old-000001')).messages).toEqual([]);
    expect((await chat.open('buyer-new-000001')).messages).toHaveLength(2);
  });
});
