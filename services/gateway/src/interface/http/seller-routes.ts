import {
  isoDateSchema,
  productIdSchema,
  sellerActionSchema,
  sendMessageSchema,
  setModeSchema,
} from '@toko/contracts';
import { AppError } from '@toko/platform';
import type { ServerResponse } from 'node:http';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthService } from '../../application/auth-service.js';
import { can, type SellerIdentity, type SellerPermission } from '../../domain/policy.js';
import { existingBuyerId, type Upstreams } from './buyer-routes.js';
import { pipe, relay } from './upstream.js';

const SESSION_COOKIE = 'seller_session';
const loginSchema = z.object({ username: z.string().max(60), password: z.string().max(200) });
const idParams = z.object({ id: z.uuid() });
const productParams = z.object({ id: productIdSchema });

declare module 'fastify' {
  interface FastifyRequest {
    seller?: SellerIdentity;
  }
}

export function registerSellerRoutes(
  app: FastifyInstance,
  up: Upstreams,
  auth: AuthService,
  secureCookies: boolean,
  track: (response: ServerResponse) => void,
): void {
  const startSession = (reply: FastifyReply, token: string) =>
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: secureCookies,
      path: '/api/seller',
      maxAge: 12 * 3600,
    });

  const allow = (request: FastifyRequest, permission: SellerPermission) => {
    if (!request.seller || !can(request.seller, permission)) {
      throw new AppError('FORBIDDEN', 'Akun ini tidak boleh melakukan itu', 403);
    }
  };

  app.post(
    '/api/seller/login',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const { username, password } = loginSchema.parse(request.body);
      const token = await auth.login(username, password);
      if (!token) throw new AppError('INVALID_LOGIN', 'Username atau kata sandi salah', 401);
      return startSession(reply, token).send({ ok: true });
    },
  );

  app.post('/api/seller/demo', async (_request, reply) =>
    startSession(reply, await auth.demoLogin()).send({ ok: true }),
  );

  // Semua route penjual lain butuh sesi.
  void app.register((routes, _options, done) => {
    routes.addHook('onRequest', async (request) => {
      const token = request.cookies[SESSION_COOKIE];
      const seller = token ? await auth.session(token) : null;
      if (!seller) throw new AppError('UNAUTHORIZED', 'Silakan masuk dulu', 401);
      request.seller = { role: seller.role, buyerId: existingBuyerId(request) };
    });

    routes.get('/api/seller/me', (request) => ({ role: request.seller?.role }));

    routes.post('/api/seller/logout', async (request, reply) => {
      const token = request.cookies[SESSION_COOKIE];
      if (token) await auth.logout(token);
      return reply.clearCookie(SESSION_COOKIE, { path: '/api/seller' }).send({ ok: true });
    });

    const scope = (request: FastifyRequest) =>
      request.seller?.role === 'owner'
        ? ''
        : `?buyerId=${encodeURIComponent(request.seller?.buyerId ?? '-')}`;

    routes.get('/api/seller/orders', async (request, reply) =>
      relay(reply, await up.order.call({ path: `/seller/orders${scope(request)}` })),
    );

    routes.post('/api/seller/orders/:id/action', async (request, reply) => {
      const { id } = idParams.parse(request.params);
      const body = sellerActionSchema.parse(request.body);
      if (request.seller?.role !== 'owner') {
        const current = await up.order.call({ path: `/seller/orders/${id}` });
        if (!current.ok) return relay(reply, current);
        const { buyerId } = z.object({ buyerId: z.string() }).parse(await current.json());
        allow(request, { type: 'handle_buyer', buyerId });
      }
      return relay(
        reply,
        await up.order.call({ path: `/seller/orders/${id}/action`, method: 'POST', body }),
      );
    });

    routes.get('/api/seller/products', async (_request, reply) =>
      relay(reply, await up.catalog.call({ path: '/products' })),
    );
    routes.put('/api/seller/products/:id/stock', async (request, reply) => {
      allow(request, { type: 'edit_products' });
      const { id } = productParams.parse(request.params);
      const res = await up.catalog.call({
        path: `/products/${id}/stock`,
        method: 'PUT',
        body: request.body,
      });
      return res.status === 204 ? reply.send({ ok: true }) : relay(reply, res);
    });
    routes.put('/api/seller/products/:id/capacity/:date', async (request, reply) => {
      allow(request, { type: 'edit_products' });
      const { id, date } = z
        .object({ id: productIdSchema, date: isoDateSchema })
        .parse(request.params);
      const res = await up.catalog.call({
        path: `/products/${id}/capacity/${date}`,
        method: 'PUT',
        body: request.body,
      });
      return res.status === 204 ? reply.send({ ok: true }) : relay(reply, res);
    });

    /** Percakapan yang boleh dilihat: semua untuk pemilik, milik browser ini untuk demo. */
    async function conversations(request: FastifyRequest) {
      // Demo hanya melihat percakapan miliknya; disaring di chat supaya tidak tergeser batas daftar.
      const own =
        request.seller?.role === 'owner'
          ? ''
          : `?buyerId=${encodeURIComponent(request.seller?.buyerId ?? '-')}`;
      const res = await up.chat.call({ path: `/seller/conversations${own}` });
      if (!res.ok) throw new AppError('UPSTREAM_ERROR', 'Chat sedang tidak bisa dimuat', 502);
      const list = z
        .array(z.object({ id: z.string(), buyerId: z.string() }).loose())
        .parse(await res.json());
      const seller = request.seller;
      if (!seller) return [];
      return list.filter((c) => can(seller, { type: 'handle_buyer', buyerId: c.buyerId }));
    }
    async function ownConversation(request: FastifyRequest): Promise<string> {
      const { id } = idParams.parse(request.params);
      if (!(await conversations(request)).some((c) => c.id === id)) {
        throw new AppError('FORBIDDEN', 'Akun ini tidak boleh melakukan itu', 403);
      }
      return id;
    }

    routes.get('/api/seller/conversations', conversations);
    routes.get('/api/seller/conversations/:id/messages', async (request, reply) => {
      const id = await ownConversation(request);
      return relay(reply, await up.chat.call({ path: `/seller/conversations/${id}/messages` }));
    });
    routes.post('/api/seller/conversations/:id/messages', async (request, reply) => {
      const id = await ownConversation(request);
      const body = sendMessageSchema.parse(request.body);
      return relay(
        reply,
        await up.chat.call({ path: `/seller/conversations/${id}/messages`, method: 'POST', body }),
      );
    });
    routes.post('/api/seller/conversations/:id/mode', async (request, reply) => {
      const id = await ownConversation(request);
      const body = setModeSchema.parse(request.body);
      const res = await up.chat.call({
        path: `/seller/conversations/${id}/mode`,
        method: 'POST',
        body,
      });
      return res.status === 204 ? reply.send({ ok: true }) : relay(reply, res);
    });

    /** Menautkan nomor WhatsApp toko lewat QR. Hanya pemilik. */
    const whatsapp = (request: FastifyRequest) => {
      allow(request, { type: 'manage_whatsapp' });
      if (!up.whatsapp) {
        throw new AppError('WHATSAPP_DISABLED', 'Kanal WhatsApp belum dipasang di server ini', 503);
      }
      return up.whatsapp;
    };
    routes.get('/api/seller/whatsapp', async (request, reply) =>
      relay(reply, await whatsapp(request).call({ path: '/link' })),
    );
    routes.post('/api/seller/whatsapp/:action', async (request, reply) => {
      const { action } = z.object({ action: z.enum(['connect', 'logout']) }).parse(request.params);
      return relay(
        reply,
        await whatsapp(request).call({ path: `/link/${action}`, method: 'POST', body: {} }),
      );
    });

    routes.get('/api/seller/events', async (request, reply) => {
      const owner = request.seller?.role === 'owner';
      const buyerId = request.seller?.buyerId;
      if (!owner && !buyerId) throw new AppError('FORBIDDEN', 'Buka chat pembeli dulu', 403);
      const response = owner
        ? await up.chat.call({ path: '/seller/events', timeoutMs: 0 })
        : await up.chat.call({ path: '/events', buyerId: buyerId ?? '', timeoutMs: 0 });
      pipe(reply, response, track);
      return reply;
    });
    done();
  });
}
