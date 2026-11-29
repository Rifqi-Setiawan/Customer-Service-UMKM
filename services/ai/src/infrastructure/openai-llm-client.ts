import type { LlmClient, LlmMessage, ToolCall } from '../application/ports/llm-client.js';

interface StreamChunk {
  choices?: {
    delta?: {
      content?: string | null;
      tool_calls?: {
        index: number;
        id?: string;
        function?: { name?: string; arguments?: string };
      }[];
    };
  }[];
  usage?: { total_tokens?: number } | null;
}

const toWire = (message: LlmMessage): Record<string, unknown> => {
  if (message.role === 'tool') {
    return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
  }
  if (message.role === 'assistant' && message.toolCalls?.length) {
    return {
      role: 'assistant',
      content: message.content || null,
      tool_calls: message.toolCalls.map((call) => ({
        id: call.id,
        type: 'function',
        function: { name: call.name, arguments: call.arguments },
      })),
    };
  }
  return { role: message.role, content: message.content };
};

/** Adapter untuk API chat completions yang kompatibel OpenAI (termasuk 9router). */
export function openAiLlmClient(options: {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
}): LlmClient {
  return {
    async *stream(request) {
      const response = await fetch(`${options.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        signal: AbortSignal.timeout(options.timeoutMs),
        headers: {
          authorization: `Bearer ${options.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: options.model,
          stream: true,
          stream_options: { include_usage: true },
          messages: request.messages.map(toWire),
          ...(request.tools.length > 0
            ? {
                tools: request.tools.map((tool) => ({
                  type: 'function',
                  function: tool,
                })),
              }
            : {}),
        }),
      });
      if (!response.ok || !response.body) {
        throw new Error(`LLM answered ${String(response.status)}`);
      }

      const pending = new Map<number, ToolCall>();
      const flush = function* () {
        if (pending.size === 0) return;
        const calls = [...pending.entries()].sort(([a], [b]) => a - b).map(([, call]) => call);
        pending.clear();
        yield { type: 'tool_calls' as const, calls };
      };

      const decoder = new TextDecoder();
      let buffer = '';
      for await (const bytes of response.body as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(bytes, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') continue;
          const chunk = JSON.parse(data) as StreamChunk;
          for (const choice of chunk.choices ?? []) {
            if (choice.delta?.content) yield { type: 'text' as const, delta: choice.delta.content };
            for (const part of choice.delta?.tool_calls ?? []) {
              const call = pending.get(part.index) ?? { id: '', name: '', arguments: '' };
              call.id ||= part.id ?? '';
              call.name += part.function?.name ?? '';
              call.arguments += part.function?.arguments ?? '';
              pending.set(part.index, call);
            }
          }
          if (chunk.usage?.total_tokens !== undefined) {
            yield* flush();
            yield { type: 'usage' as const, tokens: chunk.usage.total_tokens };
          }
        }
      }
      yield* flush();
    },
  };
}
