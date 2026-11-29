import { replyChunkSchema } from '@toko/contracts';
import { INTERNAL_TOKEN_HEADER } from '@toko/platform';
import type { AssistantGateway } from '../application/ports/assistant-gateway.js';

export function httpAssistantGateway(options: {
  baseUrl: string;
  token: string;
  timeoutMs: number;
}): AssistantGateway {
  return {
    async reply(request, onDelta) {
      const response = await fetch(new URL('/reply', options.baseUrl), {
        method: 'POST',
        signal: AbortSignal.timeout(options.timeoutMs),
        headers: { [INTERNAL_TOKEN_HEADER]: options.token, 'content-type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (!response.ok || !response.body) throw new Error(`ai answered ${String(response.status)}`);
      const decoder = new TextDecoder();
      let buffer = '';
      for await (const bytes of response.body as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(bytes, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.trim()) continue;
          const chunk = replyChunkSchema.parse(JSON.parse(line));
          if (chunk.type === 'delta') onDelta(chunk.text);
          else return chunk;
        }
      }
      throw new Error('ai stream ended without a final answer');
    },
  };
}
