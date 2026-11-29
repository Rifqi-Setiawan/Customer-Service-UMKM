import { createCircuitBreaker } from '@toko/platform';
import type { LlmClient, LlmEvent } from '../application/ports/llm-client.js';

/**
 * Setelah 3 kegagalan beruntun, LLM tidak dipanggil selama 30 detik. Hanya menunggu event
 * pertama yang dijaga breaker; sisanya langsung diteruskan supaya streaming tetap terasa.
 */
export function guardedLlmClient(inner: LlmClient): LlmClient {
  const breaker = createCircuitBreaker({ failureThreshold: 3, coolDownMs: 30_000 });
  return {
    async *stream(request) {
      // Model baru dipanggil di dalam breaker, supaya tidak dipanggil sama sekali saat breaker terbuka.
      let events: AsyncIterator<LlmEvent> | undefined;
      const first = await breaker.run(() => {
        events = inner.stream(request)[Symbol.asyncIterator]();
        return events.next();
      });
      if (!events) return;
      if (first.done) return;
      yield first.value;
      for (let next = await events.next(); !next.done; next = await events.next()) {
        yield next.value;
      }
    },
  };
}
