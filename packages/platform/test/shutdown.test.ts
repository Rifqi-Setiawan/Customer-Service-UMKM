import { setTimeout as sleep } from 'node:timers/promises';
import { describe, expect, it, vi } from 'vitest';
import { createHttpServer, createLogger, createShutdown } from '../src/index.js';

const logger = createLogger({ service: 't', level: 'silent' });

describe('createShutdown', () => {
  it('lets an in-flight request finish before exiting', async () => {
    const app = createHttpServer({ logger });
    app.get('/slow', async () => {
      await sleep(200);
      return { done: true };
    });
    const address = await app.listen({ port: 0, host: '127.0.0.1' });
    const exit = vi.fn();
    const shutdown = createShutdown({
      closers: [() => app.close()],
      timeoutMs: 2000,
      logger,
      exit,
    });

    const request = fetch(`${address}/slow`);
    await sleep(50);
    const stopping = shutdown('SIGTERM');

    const response = await request;
    expect(response.status).toBe(200);
    await stopping;
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
  });

  it('forces exit 1 when a closer hangs', async () => {
    const exit = vi.fn();
    const shutdown = createShutdown({
      closers: [() => new Promise(() => undefined)],
      timeoutMs: 50,
      logger,
      exit,
    });
    await shutdown('SIGTERM');
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('exits 1 when a closer fails', async () => {
    const exit = vi.fn();
    const shutdown = createShutdown({
      closers: [() => Promise.reject(new Error('x'))],
      timeoutMs: 500,
      logger,
      exit,
    });
    await shutdown('SIGINT');
    expect(exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('runs closers once when signalled twice', async () => {
    const closer = vi.fn(() => Promise.resolve());
    const exit = vi.fn();
    const shutdown = createShutdown({ closers: [closer], timeoutMs: 500, logger, exit });
    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);
    expect(closer).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });
});
