import { afterAll, describe, expect, it } from 'vitest';
import { createHttpServer, createLogger, requireInternalToken } from '../src/index.js';

const TOKEN = 'internal-token-for-tests';

describe('requireInternalToken', () => {
  const app = createHttpServer({ logger: createLogger({ service: 't', level: 'silent' }) });
  app.get('/secret', { onRequest: requireInternalToken(TOKEN) }, () => ({ ok: true }));
  afterAll(() => app.close());

  it.each([undefined, '', 'wrong', `${TOKEN}x`])('rejects token %s', async (token) => {
    const res = await app.inject({
      url: '/secret',
      headers: token === undefined ? {} : { 'x-internal-token': token },
    });
    expect(res.statusCode).toBe(401);
  });

  it('accepts the right token', async () => {
    const res = await app.inject({ url: '/secret', headers: { 'x-internal-token': TOKEN } });
    expect(res.statusCode).toBe(200);
  });
});
