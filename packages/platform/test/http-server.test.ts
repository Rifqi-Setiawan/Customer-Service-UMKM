import { errorBodySchema } from '@toko/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppError, createHttpServer, createLogger } from '../src/index.js';

describe('createHttpServer', () => {
  let app: ReturnType<typeof createHttpServer>;

  beforeEach(() => {
    app = createHttpServer({ logger: createLogger({ service: 't', level: 'silent' }) });
    app.get('/ok', () => ({ ok: true }));
    app.get('/known', () => {
      throw new AppError('NOT_FOUND', 'x', 404);
    });
    app.get('/boom', () => {
      throw new Error('db password wrong');
    });
    app.post('/body', () => ({ ok: true }));
  });
  afterEach(() => app.close());

  it('echoes a well-formed request id', async () => {
    const res = await app.inject({ url: '/ok', headers: { 'x-request-id': 'abcd-1234-efgh' } });
    expect(res.headers['x-request-id']).toBe('abcd-1234-efgh');
  });

  it.each(['bad id!', 'a'.repeat(200)])('replaces an unsafe request id %#', async (unsafe) => {
    const res = await app.inject({ url: '/ok', headers: { 'x-request-id': unsafe } });
    expect(res.headers['x-request-id']).not.toBe(unsafe);
    expect(res.headers['x-request-id']).toMatch(/^[A-Za-z0-9-]{8,64}$/);
  });

  it('renders AppError with its status and code', async () => {
    const res = await app.inject('/known');
    expect(res.statusCode).toBe(404);
    expect(errorBodySchema.parse(res.json()).error.code).toBe('NOT_FOUND');
  });

  it('hides the details of unexpected errors', async () => {
    const res = await app.inject('/boom');
    expect(res.statusCode).toBe(500);
    expect(errorBodySchema.parse(res.json()).error.code).toBe('INTERNAL');
    expect(res.body).not.toContain('password');
  });

  it('uses the same shape for unknown routes', async () => {
    const res = await app.inject('/nope');
    expect(res.statusCode).toBe(404);
    expect(errorBodySchema.parse(res.json()).error.code).toBe('NOT_FOUND');
  });

  it('reports malformed JSON as a client error', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/body',
      headers: { 'content-type': 'application/json' },
      payload: '{oops',
    });
    expect(res.statusCode).toBe(400);
    expect(errorBodySchema.parse(res.json()).error.code).toBe('BAD_REQUEST');
  });
});
