// LLM tiruan berprotokol OpenAI untuk E2E: perilakunya bisa ditebak, jadi tes tidak bergantung model.
import { createServer } from 'node:http';

const pickup = () => new Date(Date.now() + (7 * 24 + 7) * 3_600_000).toISOString().slice(0, 10);
const sse = (res, chunks) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const chunk of chunks) res.write(`data: ${JSON.stringify(chunk)}\n\n`);
  res.end('data: [DONE]\n\n');
};
const text = (t) => [
  { choices: [{ delta: { content: t } }] },
  { choices: [], usage: { total_tokens: 10 } },
];
const tool = (name, args) => [
  {
    choices: [
      {
        delta: {
          tool_calls: [
            { index: 0, id: `c-${name}`, function: { name, arguments: JSON.stringify(args) } },
          ],
        },
      },
    ],
  },
  { choices: [], usage: { total_tokens: 10 } },
];

createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    if (req.url === '/health') return res.end('ok');
    const { messages } = JSON.parse(body);
    const last = messages.at(-1);
    if (last.role === 'tool')
      return sse(res, text('Draft sudah saya buat. Silakan tekan Konfirmasi.'));
    const said = String(last.content).toLowerCase();
    if (said.includes('pesan')) {
      return sse(
        res,
        tool('createOrderDraft', {
          pickupDate: pickup(),
          items: [{ productId: 'bolu-pandan', quantity: 1 }],
        }),
      );
    }
    if (said.includes('komplain')) return sse(res, tool('requestHandoff', { reason: 'komplain' }));
    return sse(res, text('Halo! Ada yang bisa dibantu?'));
  });
}).listen(8080);
