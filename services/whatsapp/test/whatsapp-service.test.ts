import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ChatMessage, OrderDto } from '@toko/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ChatGateway, OrderGateway } from '../src/application/ports.js';
import {
  createWhatsAppService,
  NotConnected,
  type WhatsAppService,
} from '../src/application/whatsapp-service.js';
import { Rejected } from '../src/domain/errors.js';
import { fileContactStore } from '../src/infrastructure/file-contact-store.js';

const JID = '6281200000001@s.whatsapp.net';
let dir: string;
let sent: { chatId: string; text: string }[];
let asked: { buyerId: string; text: string }[];
let calls: string[];
let orders: OrderDto[];
let online: boolean;
let chatError: Error | null;
let service: WhatsAppService;
let ids: number;

const order = (over: Partial<OrderDto>): OrderDto => ({
  id: '00000000-0000-4000-8000-000000000001',
  code: 'K0001',
  buyerId: 'wa-1',
  buyerName: null,
  status: 'draft',
  kind: 'preorder',
  pickupDate: '2026-12-07',
  items: [{ productId: 'bolu-pandan', name: 'Bolu Pandan', unitPrice: 55_000, quantity: 1 }],
  total: 55_000,
  amountDue: 27_500,
  createdAt: '2026-11-30T01:00:00.000Z',
  expiresAt: null,
  ...over,
});

const message = (over: Partial<ChatMessage>): ChatMessage => ({
  id: '00000000-0000-4000-8000-0000000000m1',
  conversationId: '00000000-0000-4000-8000-0000000000c1',
  role: 'bot',
  content: 'Halo!',
  draftOrderId: null,
  createdAt: '2026-11-30T01:00:00.000Z',
  ...over,
});

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'wa-test-'));
  sent = [];
  asked = [];
  calls = [];
  orders = [];
  online = true;
  chatError = null;
  ids = 0;
  const chat: ChatGateway = {
    send(buyerId, text) {
      asked.push({ buyerId, text });
      return chatError ? Promise.reject(chatError) : Promise.resolve();
    },
  };
  const act = (name: string) => (_buyer: string, id: string) => {
    calls.push(`${name} ${id}`);
    return Promise.resolve(order({ id, status: 'reserving' }));
  };
  const orderGateway: OrderGateway = {
    list: () => Promise.resolve(orders),
    get: (_buyer, id) => Promise.resolve(orders.find((o) => o.id === id) ?? order({ id })),
    confirm: (_buyer, id, name) => {
      calls.push(`confirm ${id} ${name}`);
      return Promise.resolve(order({ id, status: 'reserving' }));
    },
    pay: act('pay'),
    cancel: act('cancel'),
  };
  service = createWhatsAppService({
    messenger: {
      connected: () => online,
      send(chatId, text) {
        sent.push({ chatId, text });
        return Promise.resolve();
      },
      typing: () => Promise.resolve(),
    },
    chat,
    orders: orderGateway,
    contacts: fileContactStore(join(dir, 'contacts.json')),
    newBuyerId: () => String((ids += 1)),
  });
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('incoming WhatsApp messages', () => {
  it('gives each chat one stable buyer id and asks the assistant', async () => {
    await service.onIncoming(JID, 'brownies ada?');
    await service.onIncoming(JID, 'buat sabtu');
    await service.onIncoming('6281200000002@s.whatsapp.net', 'halo');
    expect(asked).toEqual([
      { buyerId: 'wa-1', text: 'brownies ada?' },
      { buyerId: 'wa-1', text: 'buat sabtu' },
      { buyerId: 'wa-2', text: 'halo' },
    ]);
    expect(sent).toEqual([]); // jawaban datang lewat event
  });

  it('passes a rejection such as the rate limit back to the buyer', async () => {
    chatError = new Rejected('Terlalu banyak pesan, tunggu sebentar ya');
    await service.onIncoming(JID, 'halo');
    expect(sent).toEqual([{ chatId: JID, text: 'Terlalu banyak pesan, tunggu sebentar ya' }]);
  });

  it('confirms the newest draft directly with the order service', async () => {
    orders = [
      order({ id: '00000000-0000-4000-8000-00000000000a', createdAt: '2026-11-30T01:00:00Z' }),
      order({ id: '00000000-0000-4000-8000-00000000000b', createdAt: '2026-11-30T02:00:00Z' }),
    ];
    await service.onIncoming(JID, 'KONFIRMASI Sari');
    expect(calls).toEqual(['confirm 00000000-0000-4000-8000-00000000000b Sari']);
    expect(asked).toEqual([]);
    expect(sent[0]?.text).toContain('*BAYAR*');
  });

  it('asks for a nickname and explains when there is nothing to act on', async () => {
    await service.onIncoming(JID, 'konfirmasi');
    await service.onIncoming(JID, 'bayar');
    await service.onIncoming(JID, 'batal');
    expect(sent.map((s) => s.text)).toEqual([
      'Tulis nama panggilanmu, contoh: *KONFIRMASI Sari*',
      'Tidak ada pesanan yang menunggu pembayaran.',
      'Tidak ada pesanan yang bisa dibatalkan.',
    ]);
    expect(calls).toEqual([]);
  });

  it('pays and cancels the order waiting for it', async () => {
    orders = [order({ status: 'awaiting_payment' })];
    await service.onIncoming(JID, 'bayar');
    await service.onIncoming(JID, 'batal');
    expect(calls).toEqual([
      'pay 00000000-0000-4000-8000-000000000001',
      'cancel 00000000-0000-4000-8000-000000000001',
    ]);
  });
});

describe('messages posted in chat', () => {
  beforeEach(async () => {
    await service.onIncoming(JID, 'halo');
  });

  it('forwards assistant, seller and system messages to the buyer once', async () => {
    await service.onPosted('e1', { buyerId: 'wa-1', message: message({ content: '**Ada** kak' }) });
    await service.onPosted('e1', { buyerId: 'wa-1', message: message({ content: '**Ada** kak' }) });
    await service.onPosted('e2', {
      buyerId: 'wa-1',
      message: message({ role: 'seller', content: 'Siap' }),
    });
    expect(sent).toEqual([
      { chatId: JID, text: '*Ada* kak' },
      { chatId: JID, text: '*Penjual:* Siap' },
    ]);
  });

  it('ignores web buyers and the buyer’s own messages', async () => {
    await service.onPosted('e1', { buyerId: 'b-web', message: message({}) });
    await service.onPosted('e2', { buyerId: 'wa-1', message: message({ role: 'buyer' }) });
    expect(sent).toEqual([]);
  });

  it('adds the draft summary and commands to a draft answer', async () => {
    orders = [order({})];
    await service.onPosted('e1', {
      buyerId: 'wa-1',
      message: message({
        content: 'Draft sudah saya buat.',
        draftOrderId: '00000000-0000-4000-8000-000000000001',
      }),
    });
    expect(sent[0]?.text).toContain('*Draft pesanan K0001*');
    expect(sent[0]?.text).toContain('KONFIRMASI');
  });

  it('asks for a retry while WhatsApp is disconnected', async () => {
    online = false;
    await expect(
      service.onPosted('e1', { buyerId: 'wa-1', message: message({}) }),
    ).rejects.toBeInstanceOf(NotConnected);
    online = true;
    await service.onPosted('e1', { buyerId: 'wa-1', message: message({}) });
    expect(sent).toHaveLength(1);
  });

  it('remembers contacts and deliveries across restarts', async () => {
    await service.onPosted('e1', { buyerId: 'wa-1', message: message({}) });
    const reopened = fileContactStore(join(dir, 'contacts.json'));
    expect(await reopened.chatFor('wa-1')).toBe(JID);
    expect(await reopened.delivered('e1')).toBe(true);
  });
});
