import {
  confirmOrderSchema,
  createDraftRequestSchema,
  sellerActionSchema,
  type OrderDto,
} from '@toko/contracts';
import { requireInternalToken } from '@toko/platform';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { OrderService } from '../../application/order-service.js';
import { amountDue, type Order } from '../../domain/order.js';

const params = z.object({ id: z.uuid() });
const buyerSchema = z.object({ 'x-buyer-id': z.string().min(8).max(64) });
const keySchema = z.object({ 'idempotency-key': z.string().min(8).max(100).optional() });

const toDto = (order: Order): OrderDto => ({
  id: order.id,
  code: order.code,
  buyerId: order.buyerId,
  buyerName: order.buyerName,
  status: order.status,
  kind: order.kind,
  pickupDate: order.pickupDate,
  items: order.items,
  total: order.total,
  amountDue: amountDue(order),
  createdAt: order.createdAt.toISOString(),
  expiresAt: order.expiresAt?.toISOString() ?? null,
});

/** Identitas pembeli dipasang service pemanggil (gateway/ai), bukan berasal dari badan request. */
const buyerOf = (request: FastifyRequest): string =>
  buyerSchema.parse(request.headers)['x-buyer-id'];
const idOf = (request: FastifyRequest): string => params.parse(request.params).id;

export function registerOrderRoutes(
  app: FastifyInstance,
  orders: OrderService,
  internalToken: string,
): void {
  void app.register((routes, _options, done) => {
    routes.addHook('onRequest', requireInternalToken(internalToken));

    routes.post('/orders', async (request, reply) => {
      const order = await orders.createDraft(
        buyerOf(request),
        createDraftRequestSchema.parse(request.body),
        keySchema.parse(request.headers)['idempotency-key'],
      );
      return reply.status(201).send(toDto(order));
    });
    routes.get('/orders', async (request) =>
      (await orders.listByBuyer(buyerOf(request))).map(toDto),
    );
    routes.get('/orders/:id', async (request) =>
      toDto(await orders.get(idOf(request), buyerOf(request))),
    );
    routes.post('/orders/:id/confirm', async (request) => {
      const { buyerName } = confirmOrderSchema.parse(request.body);
      return toDto(await orders.confirm(idOf(request), buyerOf(request), buyerName));
    });
    routes.post('/orders/:id/pay', async (request) =>
      toDto(await orders.pay(idOf(request), buyerOf(request))),
    );
    routes.post('/orders/:id/cancel', async (request) =>
      toDto(await orders.cancel(idOf(request), buyerOf(request))),
    );

    routes.get('/seller/orders', async (request) => {
      const { buyerId } = z.object({ buyerId: z.string().optional() }).parse(request.query);
      return (await orders.listForSeller(buyerId)).map(toDto);
    });
    routes.get('/seller/orders/:id', async (request) =>
      toDto(await orders.getForSeller(idOf(request))),
    );
    routes.post('/seller/orders/:id/action', async (request) => {
      const { action } = sellerActionSchema.parse(request.body);
      return toDto(await orders.sellerAction(idOf(request), action));
    });
    done();
  });
}
