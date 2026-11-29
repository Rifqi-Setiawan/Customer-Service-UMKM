import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { LlmEvent } from '../src/application/ports/llm-client.js';
import { openAiLlmClient } from '../src/infrastructure/openai-llm-client.js';

const servers: Server[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) {
    s.closeAllConnections();
    s.close();
  }
});

async function serve(chunks: unknown[], status = 200) {
  let received: { headers: Record<string, unknown>; body: unknown } | undefined;
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString()));
    req.on('end', () => {
      received = { headers: req.headers, body: JSON.parse(body) as unknown };
      res.writeHead(status, { 'content-type': 'text/event-stream' });
      for (const chunk of chunks) res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = String((server.address() as AddressInfo).port);
  const client = openAiLlmClient({
    baseUrl: `http://127.0.0.1:${port}/v1`,
    apiKey: 'test-key',
    model: 'm',
    timeoutMs: 2000,
  });
  return { client, received: () => received };
}

const collect = async (events: AsyncIterable<LlmEvent>) => {
  const out: LlmEvent[] = [];
  for await (const e of events) out.push(e);
  return out;
};

describe('openAiLlmClient', () => {
  it('streams text, assembles tool calls split across chunks, and reports usage', async () => {
    const { client, received } = await serve([
      { choices: [{ delta: { content: 'Ha' } }] },
      { choices: [{ delta: { content: 'lo' } }] },
      {
        choices: [
          {
            delta: {
              tool_calls: [
                { index: 0, id: 'c1', function: { name: 'checkAvailability', arguments: '{"da' } },
              ],
            },
          },
        ],
      },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'te":"x"}' } }] } }] },
      { choices: [], usage: { total_tokens: 42 } },
    ]);
    const events = await collect(
      client.stream({ messages: [{ role: 'user', content: 'hi' }], tools: [] }),
    );
    expect(events).toEqual([
      { type: 'text', delta: 'Ha' },
      { type: 'text', delta: 'lo' },
      {
        type: 'tool_calls',
        calls: [{ id: 'c1', name: 'checkAvailability', arguments: '{"date":"x"}' }],
      },
      { type: 'usage', tokens: 42 },
    ]);
    expect(received()?.headers['authorization']).toBe('Bearer test-key');
    expect(received()?.body).toMatchObject({ model: 'm', stream: true });
  });

  it('fails clearly on an error status', async () => {
    const { client } = await serve([], 401);
    await expect(collect(client.stream({ messages: [], tools: [] }))).rejects.toThrow(/401/);
  });
});
