export interface ToolCall {
  id: string;
  name: string;
  /** JSON mentah dari model; belum tentu valid. */
  arguments: string;
}

export type LlmMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; content: string };

export interface LlmTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmRequest {
  messages: LlmMessage[];
  tools: LlmTool[];
}

export type LlmEvent =
  | { type: 'text'; delta: string }
  | { type: 'tool_calls'; calls: ToolCall[] }
  | { type: 'usage'; tokens: number };

export interface LlmClient {
  stream(request: LlmRequest): AsyncIterable<LlmEvent>;
}
