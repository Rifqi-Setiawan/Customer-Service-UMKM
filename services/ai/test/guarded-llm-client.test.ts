import { describe, expect, it } from 'vitest';
import type { LlmClient, LlmEvent } from '../src/application/ports/llm-client.js';
import { guardedLlmClient } from '../src/infrastructure/guarded-llm-client.js';

describe('guardedLlmClient', () => {
  it('passes events through as they arrive', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    const inner: LlmClient = {
      async *stream() {
        yield { type: 'text', delta: 'Ha' } satisfies LlmEvent;
        await held;
        yield { type: 'text', delta: 'lo' } satisfies LlmEvent;
      },
    };
    const stream = guardedLlmClient(inner).stream({ messages: [], tools: [] });
    const iterator = stream[Symbol.asyncIterator]();
    const first = await Promise.race([
      iterator.next(),
      new Promise((r) => {
        setTimeout(() => {
          r('blocked');
        }, 500);
      }),
    ]);
    expect(first).toEqual({ done: false, value: { type: 'text', delta: 'Ha' } });
    release();
    expect(await iterator.next()).toEqual({ done: false, value: { type: 'text', delta: 'lo' } });
  });

  it('stops calling a failing model', async () => {
    let calls = 0;
    const inner: LlmClient = {
      stream() {
        calls += 1;
        return {
          [Symbol.asyncIterator]: () => ({ next: () => Promise.reject(new Error('502')) }),
        };
      },
    };
    const guarded = guardedLlmClient(inner);
    for (let i = 0; i < 5; i += 1) {
      await expect(
        (async () => {
          const events: LlmEvent[] = [];
          for await (const event of guarded.stream({ messages: [], tools: [] })) events.push(event);
        })(),
      ).rejects.toThrow();
    }
    expect(calls).toBe(3);
  });
});
