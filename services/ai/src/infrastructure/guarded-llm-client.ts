import { createCircuitBreaker } from '@toko/platform';
import type { LlmClient } from '../application/ports/llm-client.js';

/** Setelah 3 kegagalan beruntun, LLM tidak dipanggil selama 30 detik. */
export function guardedLlmClient(inner: LlmClient): LlmClient {
  const breaker = createCircuitBreaker({ failureThreshold: 3, coolDownMs: 30_000 });
  return {
    async *stream(request) {
      const events = await breaker.run(async () => {
        const collected = [];
        for await (const event of inner.stream(request)) collected.push(event);
        return collected;
      });
      yield* events;
    },
  };
}
