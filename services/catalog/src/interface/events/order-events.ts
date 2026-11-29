import { orderEventSchema, type EventEnvelope } from '@toko/contracts';
import type { CatalogService } from '../../application/catalog-service.js';

export const ORDER_EVENTS = [
  'order.expired',
  'order.rejected',
  'order.cancelled',
  'order.completed',
];

/** Idempoten: release dan commit aman diulang, jadi pengiriman ganda tidak berbahaya. */
export async function handleOrderEvent(
  catalog: CatalogService,
  event: EventEnvelope,
): Promise<void> {
  const order = orderEventSchema.parse(event.data);
  if (event.type === 'order.completed') {
    await catalog.commit(order.orderId);
    return;
  }
  if (event.type === 'order.cancelled' && !order.releaseStock) return;
  await catalog.release(order.orderId);
}
