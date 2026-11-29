import { availabilitySchema, errorBodySchema, orderSchema, productSchema } from '@toko/contracts';
import { INTERNAL_TOKEN_HEADER } from '@toko/platform';
import { z } from 'zod';
import { ShopError, type ShopGateway } from '../application/ports/shop-gateway.js';

export function httpShopGateway(options: {
  catalogUrl: string;
  orderUrl: string;
  token: string;
  timeoutMs: number;
}): ShopGateway {
  async function call<S extends z.ZodType>(
    url: URL,
    schema: S,
    init: { body?: unknown; headers?: Record<string, string> } = {},
  ): Promise<z.infer<S>> {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(options.timeoutMs),
      method: init.body === undefined ? 'GET' : 'POST',
      headers: {
        [INTERNAL_TOKEN_HEADER]: options.token,
        ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...init.headers,
      },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
    const payload: unknown = await response.json();
    if (response.status >= 400 && response.status < 500) {
      throw new ShopError(errorBodySchema.safeParse(payload).data?.error.message ?? 'Ditolak toko');
    }
    if (!response.ok) throw new Error(`shop answered ${String(response.status)}`);
    return schema.parse(payload);
  }

  return {
    products: () => call(new URL('/products', options.catalogUrl), z.array(productSchema.loose())),
    availability: (date) =>
      call(
        new URL(`/availability?date=${encodeURIComponent(date)}`, options.catalogUrl),
        availabilitySchema,
      ),
    async createDraft(buyerId, request, idempotencyKey) {
      const order = await call(new URL('/orders', options.orderUrl), orderSchema, {
        body: request,
        headers: { 'x-buyer-id': buyerId, 'idempotency-key': idempotencyKey },
      });
      return {
        id: order.id,
        code: order.code,
        total: order.total,
        amountDue: order.amountDue,
        pickupDate: order.pickupDate,
        items: order.items.map(({ name, quantity, unitPrice }) => ({ name, quantity, unitPrice })),
      };
    },
    async myOrders(buyerId) {
      const orders = await call(new URL('/orders', options.orderUrl), z.array(orderSchema), {
        headers: { 'x-buyer-id': buyerId },
      });
      return orders.map(({ code, status, total, amountDue, pickupDate }) => ({
        code,
        status,
        total,
        amountDue,
        pickupDate,
      }));
    },
  };
}
