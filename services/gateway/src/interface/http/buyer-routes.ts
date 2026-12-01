import { randomBytes } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import { isoDateSchema } from '@toko/contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { pipe, relay, type Upstream } from './upstream.js';

const BUYER_COOKIE = 'buyer';
const orderParams = z.object({
  id: z.uuid(),
  action: z.enum(['confirm', 'pay', 'cancel']).optional(),
});

export interface Upstreams {
  catalog: Upstream;
  order: Upstream;
  chat: Upstream;
  /** null bila kanal WhatsApp tidak dipasang. */
  whatsapp: Upstream | null;
}

/** Id pembeli dari cookie bertanda tangan; dibuat baru bila tidak ada atau dipalsukan. */
export function buyerIdOf(request: FastifyRequest, reply: FastifyReply, secure: boolean): string {
  const raw = request.cookies[BUYER_COOKIE];
  const unsigned = raw ? request.unsignCookie(raw) : undefined;
  if (unsigned?.valid && unsigned.value) return unsigned.value;
  const id = `b-${randomBytes(18).toString('base64url')}`;
  void reply.setCookie(BUYER_COOKIE, id, {
    signed: true,
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return id;
}

/** Hanya cocok dengan cookie yang ada; tidak membuat yang baru. */
export function existingBuyerId(request: FastifyRequest): string | null {
  const raw = request.cookies[BUYER_COOKIE];
  const unsigned = raw ? request.unsignCookie(raw) : undefined;
  return unsigned?.valid && unsigned.value ? unsigned.value : null;
}

const PUBLIC_PRODUCT = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  priceRupiah: z.number(),
  kind: z.string().optional(),
  leadDays: z.number().optional(),
  active: z.boolean().optional(),
});

export function registerBuyerRoutes(
  app: FastifyInstance,
  up: Upstreams,
  secureCookies: boolean,
  track: (response: ServerResponse) => void,
): void {
  const buyer = (request: FastifyRequest, reply: FastifyReply) =>
    buyerIdOf(request, reply, secureCookies);

  app.get('/api/products', async (_request, reply) => {
    const response = await up.catalog.call({ path: '/products' });
    if (!response.ok) return relay(reply, response);
    const products = z.array(PUBLIC_PRODUCT).parse(await response.json());
    return products.filter((p) => p.active !== false);
  });

  app.get('/api/availability', async (request, reply) => {
    const { date } = z.object({ date: isoDateSchema }).parse(request.query);
    return relay(reply, await up.catalog.call({ path: `/availability?date=${date}` }));
  });

  app.get('/api/chat', async (request, reply) =>
    relay(reply, await up.chat.call({ path: '/conversation', buyerId: buyer(request, reply) })),
  );

  app.post('/api/chat/messages', async (request, reply) => {
    const response = await up.chat.call({
      path: '/messages',
      method: 'POST',
      body: request.body,
      buyerId: buyer(request, reply),
      timeoutMs: 0,
    });
    if (!response.ok) return relay(reply, response);
    pipe(reply, response, track);
    return reply;
  });
  app.get('/api/chat/events', async (request, reply) => {
    const response = await up.chat.call({
      path: '/events',
      buyerId: buyer(request, reply),
      timeoutMs: 0,
    });
    pipe(reply, response, track);
    return reply;
  });

  app.get('/api/orders', async (request, reply) =>
    relay(reply, await up.order.call({ path: '/orders', buyerId: buyer(request, reply) })),
  );

  app.get('/api/orders/:id', async (request, reply) => {
    const { id } = orderParams.parse(request.params);
    return relay(
      reply,
      await up.order.call({ path: `/orders/${id}`, buyerId: buyer(request, reply) }),
    );
  });

  app.post('/api/orders/:id/:action', async (request, reply) => {
    const { id, action } = orderParams.parse(request.params);
    return relay(
      reply,
      await up.order.call({
        path: `/orders/${id}/${action ?? ''}`,
        method: 'POST',
        body: request.body ?? {},
        buyerId: buyer(request, reply),
      }),
    );
  });
}
