import { Readable } from 'node:stream';
import { INTERNAL_TOKEN_HEADER } from '@toko/platform';
import type { FastifyReply } from 'fastify';

export interface Upstream {
  call(options: {
    path: string;
    method?: string;
    body?: unknown;
    buyerId?: string;
    timeoutMs?: number;
  }): Promise<Response>;
}

export function createUpstream(baseUrl: string, token: string): Upstream {
  return {
    call({ path, method = 'GET', body, buyerId, timeoutMs = 15_000 }) {
      return fetch(new URL(path, baseUrl), {
        method,
        // Stream (chat, SSE) boleh lama; selain itu dibatasi.
        signal: timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : null,
        headers: {
          [INTERNAL_TOKEN_HEADER]: token,
          ...(buyerId ? { 'x-buyer-id': buyerId } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    },
  };
}

/** Meneruskan jawaban JSON apa adanya, termasuk status dan bentuk error. */
export async function relay(reply: FastifyReply, response: Response): Promise<FastifyReply> {
  return reply
    .status(response.status)
    .type(response.headers.get('content-type') ?? 'application/json')
    .send(await response.text());
}

/** Meneruskan NDJSON atau SSE potongan demi potongan, tanpa menunggu selesai. */
export function pipe(reply: FastifyReply, response: Response): void {
  reply.hijack();
  reply.raw.writeHead(response.status, {
    'content-type': response.headers.get('content-type') ?? 'application/octet-stream',
    'cache-control': 'no-cache',
    'x-accel-buffering': 'no',
  });
  reply.raw.flushHeaders();
  if (!response.body) {
    reply.raw.end();
    return;
  }
  const stream = Readable.fromWeb(response.body);
  reply.raw.on('close', () => stream.destroy());
  stream.pipe(reply.raw);
}
