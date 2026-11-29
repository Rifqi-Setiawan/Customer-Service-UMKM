import type { LlmClient, LlmEvent, LlmRequest } from '../src/application/ports/llm-client.js';

/** LLM tiruan: tiap panggilan memutar satu skrip jawaban, dan mencatat apa yang dikirim. */
export class FakeLlm implements LlmClient {
  requests: LlmRequest[] = [];
  constructor(private readonly scripts: LlmEvent[][]) {}

  async *stream(request: LlmRequest): AsyncIterable<LlmEvent> {
    this.requests.push(structuredClone(request));
    const script = this.scripts.shift();
    if (!script) throw new Error('no more scripted replies');
    for (const event of script) {
      await Promise.resolve();
      yield event;
    }
  }
}

export const text = (value: string): LlmEvent => ({ type: 'text', delta: value });
export const call = (name: string, args: unknown, id = `call-${name}`): LlmEvent => ({
  type: 'tool_calls',
  calls: [{ id, name, arguments: JSON.stringify(args) }],
});
export const usage = (tokens: number): LlmEvent => ({ type: 'usage', tokens });
