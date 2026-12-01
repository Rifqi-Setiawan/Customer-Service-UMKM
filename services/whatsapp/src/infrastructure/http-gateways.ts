import { orderSchema, type OrderDto } from '@toko/contracts';
import { INTERNAL_TOKEN_HEADER } from '@toko/platform';
import { z } from 'zod';
import type { ChatGateway, OrderGateway } from '../application/ports.js';
import { Rejected } from '../domain/errors.js';

const errorBody = z.object({ error: z.object({ message: z.string() }) });

function caller(baseUrl: string, token: string) {
  return async (options: {
    path: string;
    buyerId: string;
    method?: string;
    body?: unknown;
    timeoutMs?: number;
  }): Promise<Response> => {
    const response = await fetch(new URL(options.path, baseUrl), {
      method: options.method ?? 'GET',
      signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
      headers: {
        [INTERNAL_TOKEN_HEADER]: token,
        'x-buyer-id': options.buyerId,
        ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
    if (response.ok) return response;
    const parsed = errorBody.safeParse(await response.json().catch(() => null));
    // 4xx membawa pesan untuk pembeli (mis. batas kecepatan); 5xx dicoba ulang oleh pemanggil.
    if (response.status < 500 && parsed.success) throw new Rejected(parsed.data.error.message);
    throw new Error(`upstream ${options.path} answered ${String(response.status)}`);
  };
}

export function httpChatGateway(baseUrl: string, token: string): ChatGateway {
  const call = caller(baseUrl, token);
  return {
    async send(buyerId, text) {
      // Jawaban di-stream sebagai NDJSON; di sini cukup ditunggu sampai selesai,
      // karena isinya juga terbit sebagai event dan dikirim dari sana.
      const response = await call({
        path: '/messages',
        method: 'POST',
        buyerId,
        body: { text: text.slice(0, 1000) },
        timeoutMs: 150_000,
      });
      await response.text();
    },
  };
}

export function httpOrderGateway(baseUrl: string, token: string): OrderGateway {
  const call = caller(baseUrl, token);
  const one = async (response: Promise<Response>): Promise<OrderDto> =>
    orderSchema.parse(await (await response).json());
  return {
    list: async (buyerId) =>
      z.array(orderSchema).parse(await (await call({ path: '/orders', buyerId })).json()),
    get: (buyerId, id) => one(call({ path: `/orders/${id}`, buyerId })),
    confirm: (buyerId, id, buyerName) =>
      one(call({ path: `/orders/${id}/confirm`, method: 'POST', buyerId, body: { buyerName } })),
    pay: (buyerId, id) =>
      one(call({ path: `/orders/${id}/pay`, method: 'POST', buyerId, body: {} })),
    cancel: (buyerId, id) =>
      one(call({ path: `/orders/${id}/cancel`, method: 'POST', buyerId, body: {} })),
  };
}
