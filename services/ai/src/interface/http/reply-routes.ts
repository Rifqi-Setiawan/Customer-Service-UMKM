import { replyRequestSchema, type ReplyChunk } from '@toko/contracts';
import { requireInternalToken, type Logger } from '@toko/platform';
import type { FastifyInstance } from 'fastify';
import type { Assistant } from '../../application/assistant.js';

const FALLBACK =
  'Maaf, asisten otomatis sedang tidak tersedia. Pesan kamu sudah diteruskan ke penjual.';

export function registerReplyRoutes(
  app: FastifyInstance,
  assistant: Assistant | undefined,
  internalToken: string,
  logger: Logger,
): void {
  app.post('/reply', { onRequest: requireInternalToken(internalToken) }, async (request, reply) => {
    const input = replyRequestSchema.parse(request.body);
    reply.hijack();
    reply.raw.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8' });
    const send = (chunk: ReplyChunk) => reply.raw.write(`${JSON.stringify(chunk)}\n`);

    try {
      if (!assistant) throw new Error('LLM is not configured');
      const result = await assistant.reply(input, (text) => send({ type: 'delta', text }));
      send({ type: 'final', ...result, degraded: false });
    } catch (error) {
      // Jawaban jujur dan penjual diberi tahu, daripada pembeli menunggu tanpa kabar.
      logger.warn({ err: error }, 'assistant unavailable, handing off');
      send({ type: 'final', text: FALLBACK, handoff: true, draftOrderId: null, degraded: true });
    }
    reply.raw.end();
  });
}
