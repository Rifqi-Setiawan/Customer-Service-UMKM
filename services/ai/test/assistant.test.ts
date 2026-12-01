import { describe, expect, it } from 'vitest';
import { BudgetExceeded, createAssistant } from '../src/application/assistant.js';
import type { ShopGateway } from '../src/application/ports/shop-gateway.js';
import { call, FakeLlm, text, usage } from './fake-llm.js';

const DRAFT_ID = '00000000-0000-4000-8000-0000000000aa';

class FakeShop implements ShopGateway {
  draftsFor: string[] = [];
  availability = (date: string) =>
    Promise.resolve({
      date,
      items: [
        {
          productId: 'brownies-panggang',
          name: 'Brownies Panggang',
          kind: 'preorder' as const,
          priceRupiah: 70_000,
          available: 5,
          reason: null,
          availableToday: null,
        },
      ],
    });
  products = () => Promise.resolve([]);
  createDraft = (buyerId: string) => {
    this.draftsFor.push(buyerId);
    return Promise.resolve({
      id: DRAFT_ID,
      code: 'K0001',
      total: 140_000,
      amountDue: 70_000,
      pickupDate: '2026-12-05',
      items: [],
    });
  };
  myOrders = () => Promise.resolve([]);
}

function setup(scripts: ConstructorParameters<typeof FakeLlm>[0], limit = 10_000) {
  const llm = new FakeLlm(scripts);
  const shop = new FakeShop();
  let used = 0;
  const assistant = createAssistant({
    llm,
    shop,
    knowledge: { search: () => Promise.resolve([{ title: 'Jam buka', content: '08.00–17.00' }]) },
    usage: {
      usedToday: () => Promise.resolve(used),
      record: (tokens) => {
        used += tokens;
        return Promise.resolve();
      },
    },
    dailyTokenLimit: limit,
    clock: () => new Date('2026-11-29T03:00:00Z'),
  });
  return { assistant, llm, shop };
}

const ask = (content: string) => ({
  buyerId: 'buyer-real-01',
  turnId: '00000000-0000-4000-8000-000000000001',
  history: [{ role: 'buyer' as const, content }],
});

describe('assistant', () => {
  it('streams a plain answer', async () => {
    const { assistant } = setup([[text('Halo, '), text('ada yang bisa dibantu?'), usage(30)]]);
    const deltas: string[] = [];
    const result = await assistant.reply(ask('halo'), (d) => deltas.push(d));
    expect(deltas.join('')).toBe('Halo, ada yang bisa dibantu?');
    expect(result).toMatchObject({ text: 'Halo, ada yang bisa dibantu?', handoff: false });
  });

  it('answers stock questions from the tool, feeding the result back to the model', async () => {
    const { assistant, llm } = setup([
      [call('checkAvailability', { date: '2026-12-05' })],
      [text('Sabtu masih ada 5.')],
    ]);
    await assistant.reply(ask('brownies tgl 5 ada?'), () => undefined);
    const toolMessage = llm.requests[1]?.messages.at(-1);
    expect(toolMessage).toMatchObject({ role: 'tool', toolCallId: 'call-checkAvailability' });
    expect(toolMessage?.content).toContain('"available":5');
  });

  it('creates drafts for the real buyer, ignoring a buyer id the model made up', async () => {
    const { assistant, shop } = setup([
      [
        call('createOrderDraft', {
          pickupDate: '2026-12-05',
          items: [{ productId: 'brownies-panggang', quantity: 2 }],
          buyerId: 'someone-else',
        }),
      ],
      [text('Draft sudah dibuat, tekan Konfirmasi.')],
    ]);
    const result = await assistant.reply(ask('pesan 2'), () => undefined);
    expect(shop.draftsFor).toEqual(['buyer-real-01']);
    expect(result.draftOrderId).toBe(DRAFT_ID);
  });

  it('returns a tool error to the model instead of crashing on bad arguments', async () => {
    const { assistant, llm } = setup([
      [call('checkAvailability', { date: 'besok' })],
      [text('Tanggalnya kapan ya?')],
    ]);
    await assistant.reply(ask('besok ada?'), () => undefined);
    expect(llm.requests[1]?.messages.at(-1)?.content).toContain('error');
  });

  it('rejects unknown tools', async () => {
    const { assistant, llm } = setup([[call('deleteEverything', {})], [text('Maaf.')]]);
    await assistant.reply(ask('hapus'), () => undefined);
    expect(llm.requests[1]?.messages.at(-1)?.content).toContain('unknown tool');
  });

  it('hands off when the model asks for a human', async () => {
    const { assistant } = setup([
      [call('requestHandoff', { reason: 'komplain' })],
      [text('Saya teruskan ke penjual ya.')],
    ]);
    await expect(assistant.reply(ask('kue saya rusak!'), () => undefined)).resolves.toMatchObject({
      handoff: true,
    });
  });

  it('stops looping after too many tool rounds and hands off', async () => {
    const loop = Array.from({ length: 10 }, () => [call('searchProducts', { query: 'x' })]);
    const { assistant, llm } = setup(loop);
    const result = await assistant.reply(ask('?'), () => undefined);
    expect(llm.requests.length).toBeLessThanOrEqual(5);
    expect(result.handoff).toBe(true);
  });

  it('makes the model answer without tools after the last tool round', async () => {
    const loop = Array.from({ length: 4 }, () => [call('searchProducts', { query: 'x' })]);
    const { assistant, llm } = setup([...loop, [text('Putri salju sedang habis, Kak.')]]);
    const result = await assistant.reply(ask('putri salju besok?'), () => undefined);
    expect(result).toMatchObject({ text: 'Putri salju sedang habis, Kak.', handoff: false });
    const final = llm.requests.at(-1);
    expect(final?.tools).toEqual([]);
    expect(final?.messages.at(-1)).toMatchObject({ role: 'system' });
  });

  it('refuses to call the model once the daily budget is used up', async () => {
    const { assistant, llm } = setup([[text('x'), usage(500)], [text('y')]], 400);
    await assistant.reply(ask('a'), () => undefined);
    await expect(assistant.reply(ask('b'), () => undefined)).rejects.toBeInstanceOf(BudgetExceeded);
    expect(llm.requests).toHaveLength(1);
  });

  it('tells the model today’s date in Jakarta and keeps the system rules first', async () => {
    const { assistant, llm } = setup([[text('ok')]]);
    await assistant.reply(ask('hari ini tanggal berapa?'), () => undefined);
    const system = llm.requests[0]?.messages[0];
    expect(system?.role).toBe('system');
    expect(system?.content).toContain('2026-11-29');
  });
});
