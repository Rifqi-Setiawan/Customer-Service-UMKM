import { replyChunkSchema } from '@toko/contracts';
import { createLogger } from '@toko/platform';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { BudgetExceeded, type Assistant } from '../src/application/assistant.js';
import { loadAiConfig } from '../src/config.js';

const TOKEN = 'internal-token-for-tests';
const config = loadAiConfig({
  DATABASE_URL: 'postgres://u:p@localhost:5432/ai',
  NATS_URL: 'nats://localhost:4222',
  CATALOG_URL: 'http://catalog:3000',
  ORDER_URL: 'http://order:3000',
  INTERNAL_TOKEN: TOKEN,
});
const body = {
  buyerId: 'buyer-real-01',
  turnId: '00000000-0000-4000-8000-000000000001',
  history: [{ role: 'buyer', content: 'halo' }],
};

function app(assistant: Assistant | undefined) {
  return buildApp({
    config,
    logger: createLogger({ service: 'ai', level: 'silent' }),
    assistant,
    probes: [],
  });
}
const lines = (payload: string) =>
  payload
    .trim()
    .split('\n')
    .map((line) => replyChunkSchema.parse(JSON.parse(line)));

describe('POST /reply', () => {
  it('streams deltas then a final line', async () => {
    const assistant: Assistant = {
      reply: (_request, onDelta) => {
        onDelta('Ha');
        onDelta('lo');
        return Promise.resolve({ text: 'Halo', handoff: false, draftOrderId: null });
      },
    };
    const res = await app(assistant).inject({
      method: 'POST',
      url: '/reply',
      headers: { 'x-internal-token': TOKEN },
      payload: body,
    });
    expect(res.headers['content-type']).toContain('application/x-ndjson');
    expect(lines(res.payload)).toEqual([
      { type: 'delta', text: 'Ha' },
      { type: 'delta', text: 'lo' },
      { type: 'final', text: 'Halo', handoff: false, draftOrderId: null, degraded: false },
    ]);
  });

  it.each([
    ['no model configured', undefined],
    [
      'budget used up',
      { reply: () => Promise.reject(new BudgetExceeded('x')) } satisfies Assistant,
    ],
    ['model failure', { reply: () => Promise.reject(new Error('502')) } satisfies Assistant],
  ])('degrades honestly and hands off when %s', async (_name, assistant) => {
    const res = await app(assistant).inject({
      method: 'POST',
      url: '/reply',
      headers: { 'x-internal-token': TOKEN },
      payload: body,
    });
    expect(lines(res.payload).at(-1)).toMatchObject({
      type: 'final',
      handoff: true,
      degraded: true,
    });
  });

  it('requires the internal token', async () => {
    const res = await app(undefined).inject({ method: 'POST', url: '/reply', payload: body });
    expect(res.statusCode).toBe(401);
  });
});
