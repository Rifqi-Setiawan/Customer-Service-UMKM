import { fileURLToPath } from 'node:url';
import type { ChatMessage } from '@toko/contracts';
import { migrate, newEvent } from '@toko/platform';
import { createTestDatabase, type TestDatabase } from '@toko/platform/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createChatService, type ChatService } from '../src/application/chat-service.js';
import type { AssistantGateway } from '../src/application/ports/assistant-gateway.js';
import { postgresChatRepository } from '../src/infrastructure/postgres-chat-repository.js';

let db: TestDatabase;
let chat: ChatService;
let now: Date;
let replies: Parameters<AssistantGateway['reply']>[0][];
let answer: Awaited<ReturnType<AssistantGateway['reply']>> | Error;
let live: { conversationId: string; message: ChatMessage }[];

const assistant: AssistantGateway = {
  reply(request, onDelta) {
    replies.push(request);
    if (answer instanceof Error) return Promise.reject(answer);
    onDelta(answer.text);
    return Promise.resolve(answer);
  },
};
const buyer = 'buyer-0000-0001';
const send = (text: string, who = buyer) => chat.send(who, text, () => undefined);
const outbox = async () =>
  (
    await db.pool.query<{ type: string }>(
      "SELECT envelope->>'type' AS type FROM outbox WHERE envelope->>'type' <> 'chat.message_posted'",
    )
  ).rows;
const posted = async () =>
  (
    await db.pool.query<{ data: { buyerId: string; message: ChatMessage } }>(
      "SELECT envelope->'data' AS data FROM outbox WHERE envelope->>'type' = 'chat.message_posted' ORDER BY seq",
    )
  ).rows.map((r) => r.data);

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool, fileURLToPath(new URL('../migrations', import.meta.url)));
});
afterAll(() => db.drop());
beforeEach(async () => {
  await db.pool.query('TRUNCATE messages, conversations, processed_events, outbox');
  now = new Date('2026-11-29T03:00:00Z');
  replies = [];
  live = [];
  answer = { text: 'Halo!', handoff: false, draftOrderId: null, degraded: false };
  chat = createChatService({
    repository: postgresChatRepository(db.pool),
    assistant,
    live: { publish: (conversationId, message) => live.push({ conversationId, message }) },
    clock: () => now,
  });
});

describe('chat', () => {
  it('stores the question and the answer, and gives the assistant the history', async () => {
    await send('halo');
    await send('brownies ada?');
    const { messages } = await chat.open(buyer);
    expect(messages.map((m) => [m.role, m.content])).toEqual([
      ['buyer', 'halo'],
      ['bot', 'Halo!'],
      ['buyer', 'brownies ada?'],
      ['bot', 'Halo!'],
    ]);
    expect(replies[1]?.history.map((h) => h.content)).toEqual(['halo', 'Halo!', 'brownies ada?']);
    expect(replies[1]?.buyerId).toBe(buyer);
  });

  it('keeps the draft id with the bot message', async () => {
    answer = {
      text: 'Draft siap',
      handoff: false,
      draftOrderId: '00000000-0000-4000-8000-0000000000aa',
      degraded: false,
    };
    await expect(send('pesan')).resolves.toMatchObject({ draftOrderId: answer.draftOrderId });
  });

  it('switches to a human and stops calling the assistant after a handoff', async () => {
    answer = { text: 'Saya teruskan.', handoff: true, draftOrderId: null, degraded: false };
    await send('kue saya rusak');
    expect((await chat.open(buyer)).conversation.mode).toBe('human');
    expect(await outbox()).toEqual([{ type: 'conversation.handoff_requested' }]);
    await expect(send('halo?')).resolves.toBeNull();
    expect(replies).toHaveLength(1);
  });

  it('answers honestly and hands off when the assistant is unreachable', async () => {
    answer = new Error('ai down');
    const reply = await send('halo');
    expect(reply?.content).toMatch(/penjual/i);
    expect((await chat.open(buyer)).conversation.mode).toBe('human');
  });

  it('limits how fast one buyer can send', async () => {
    for (let i = 0; i < 6; i += 1) await send(`pesan ${String(i)}`);
    await expect(send('lagi')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    now = new Date(now.getTime() + 61_000);
    await expect(send('lagi')).resolves.not.toBeNull();
  });

  it('lets the seller answer and hand the chat back to the bot', async () => {
    answer = { text: 'x', handoff: true, draftOrderId: null, degraded: false };
    await send('nego dong');
    const [conversation] = await chat.listForSeller();
    if (!conversation) throw new Error('conversation missing');
    await chat.sellerSend(conversation.id, 'Boleh, diskon 5%.');
    expect(live.at(-1)?.message).toMatchObject({ role: 'seller', content: 'Boleh, diskon 5%.' });
    await chat.setMode(conversation.id, 'bot');
    answer = { text: 'Ada lagi?', handoff: false, draftOrderId: null, degraded: false };
    await expect(send('makasih')).resolves.toMatchObject({ role: 'bot' });
  });

  it('writes one status message per order event, even when delivered twice', async () => {
    await send('halo');
    const event = newEvent('order.paid', {
      orderId: '00000000-0000-4000-8000-0000000000aa',
      code: 'K0001',
      buyerId: buyer,
      status: 'confirmed',
      releaseStock: true,
    });
    await chat.onOrderEvent(event);
    await chat.onOrderEvent(event);
    const system = (await chat.open(buyer)).messages.filter((m) => m.role === 'system');
    expect(system).toHaveLength(1);
    expect(system[0]?.content).toContain('K0001');
  });

  it('lists one buyer’s conversation even among many others', async () => {
    for (let i = 0; i < 105; i += 1) await chat.open(`buyer-other-${String(i).padStart(4, '0')}`);
    await send('halo');
    const mine = await chat.listForSeller(buyer);
    expect(mine.map((c) => c.buyerId)).toEqual([buyer]);
  });

  it('publishes every stored message with its buyer, for other channels', async () => {
    await send('halo');
    const [conversation] = await chat.listForSeller();
    if (!conversation) throw new Error('conversation missing');
    await chat.sellerSend(conversation.id, 'Siap kak');
    await chat.onOrderEvent(
      newEvent('order.paid', {
        orderId: '00000000-0000-4000-8000-0000000000aa',
        code: 'K0009',
        buyerId: buyer,
        status: 'confirmed',
        releaseStock: true,
      }),
    );
    expect((await posted()).map((p) => [p.buyerId, p.message.role, p.message.content])).toEqual([
      [buyer, 'buyer', 'halo'],
      [buyer, 'bot', 'Halo!'],
      [buyer, 'seller', 'Siap kak'],
      [buyer, 'system', 'Pembayaran pesanan K0009 diterima. Terima kasih!'],
    ]);
  });

  it('keeps buyers apart', async () => {
    await send('rahasia saya');
    const other = await chat.open('buyer-0000-0002');
    expect(other.messages).toEqual([]);
  });
});
