import {
  sendMessageSchema,
  setModeSchema,
  type ChatMessage,
  type SendChunk,
} from '@toko/contracts';
import type { ServerResponse } from 'node:http';
import { requireInternalToken, trackOpenStreams } from '@toko/platform';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { ChatService } from '../../application/chat-service.js';
import type { LiveHub } from '../../infrastructure/live-hub.js';

const buyerSchema = z.object({ 'x-buyer-id': z.string().min(8).max(64) });
const params = z.object({ id: z.uuid() });
const buyerOf = (request: FastifyRequest): string =>
  buyerSchema.parse(request.headers)['x-buyer-id'];

/** Server-Sent Events: pesan baru didorong ke browser tanpa polling. */
function streamEvents(
  reply: FastifyReply,
  hub: LiveHub,
  key: string,
  track: (response: ServerResponse) => void,
): void {
  reply.hijack();
  reply.raw.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  });
  // Node baru mengirim header saat ada data pertama; tanpa ini koneksi tampak menggantung
  // sampai pesan atau heartbeat pertama, dan proxy di depannya ikut menunggu.
  reply.raw.write(': connected\n\n');
  track(reply.raw);
  const write = (message: ChatMessage) => reply.raw.write(`data: ${JSON.stringify(message)}\n\n`);
  const stop = hub.listen(key, write);
  const heartbeat = setInterval(() => reply.raw.write(': keep-alive\n\n'), 25_000);
  reply.raw.on('close', () => {
    clearInterval(heartbeat);
    stop();
  });
}

export function registerChatRoutes(
  app: FastifyInstance,
  chat: ChatService,
  hub: LiveHub,
  internalToken: string,
): void {
  const track = trackOpenStreams(app);
  void app.register((routes, _options, done) => {
    routes.addHook('onRequest', requireInternalToken(internalToken));

    routes.get('/conversation', (request) => chat.open(buyerOf(request)));

    routes.post('/messages', async (request, reply) => {
      const buyerId = buyerOf(request);
      const { text } = sendMessageSchema.parse(request.body);
      // Validasi dan batas kecepatan dicek sebelum stream dibuka, supaya error tetap berstatus HTTP.
      const stream = { started: false };
      const send = (chunk: SendChunk) => {
        if (!stream.started) {
          reply.hijack();
          reply.raw.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8' });
          stream.started = true;
        }
        reply.raw.write(`${JSON.stringify(chunk)}\n`);
      };
      try {
        const answer = await chat.send(
          buyerId,
          text,
          (delta) => {
            send({ type: 'delta', text: delta });
          },
          (message) => {
            send({ type: 'message', message });
          },
        );
        if (answer) send({ type: 'message', message: answer });
      } catch (error) {
        // Sebelum stream dibuka, biarkan error handler menjawab dengan status HTTP biasa.
        if (!stream.started) throw error;
        request.log.error({ err: error }, 'reply failed after streaming started');
        send({ type: 'error', message: 'Balasan gagal disimpan, coba kirim lagi' });
      }
      send({ type: 'done' });
      reply.raw.end();
    });

    routes.get('/events', async (request, reply) => {
      const { conversation } = await chat.open(buyerOf(request));
      streamEvents(reply, hub, conversation.id, track);
    });

    routes.get('/seller/conversations', (request) =>
      chat.listForSeller(z.object({ buyerId: z.string().optional() }).parse(request.query).buyerId),
    );
    routes.get('/seller/conversations/:id/messages', (request) =>
      chat.messagesForSeller(params.parse(request.params).id),
    );
    routes.post('/seller/conversations/:id/messages', (request) =>
      chat.sellerSend(params.parse(request.params).id, sendMessageSchema.parse(request.body).text),
    );
    routes.post('/seller/conversations/:id/mode', async (request, reply) => {
      await chat.setMode(params.parse(request.params).id, setModeSchema.parse(request.body).mode);
      return reply.status(204).send();
    });
    routes.get('/seller/events', (_request, reply) => {
      streamEvents(reply, hub, '*', track);
    });
    done();
  });
}
