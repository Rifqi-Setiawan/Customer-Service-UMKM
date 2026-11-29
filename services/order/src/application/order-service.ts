import { randomUUID } from 'node:crypto';
import type { CreateDraftRequest } from '@toko/contracts';
import { OrderError } from '../domain/errors.js';
import { applyAction, createDraft, type Order, type OrderAction } from '../domain/order.js';
import {
  CatalogRejected,
  CatalogUnavailable,
  type CatalogGateway,
} from './ports/catalog-gateway.js';
import type { OrderRepository } from './ports/order-repository.js';

const STUCK_AFTER_MS = 5000;
const MAX_ATTEMPTS = 5;

export type SellerAction = 'start_production' | 'mark_ready' | 'complete' | 'cancel_by_seller';

export function createOrderService(deps: {
  repository: OrderRepository;
  catalog: CatalogGateway;
  clock: () => Date;
  onJobError?: (orderId: string, error: unknown) => void;
}) {
  const { repository, catalog, clock } = deps;
  const onJobError = deps.onJobError ?? (() => undefined);
  async function load(id: string, buyerId?: string): Promise<Order> {
    const order = await repository.find(id);
    // Pesanan orang lain dijawab sama dengan yang tidak ada, supaya keberadaannya tidak bocor.
    if (!order || (buyerId !== undefined && order.buyerId !== buyerId)) {
      throw new OrderError('ORDER_NOT_FOUND', 'Pesanan tidak ditemukan');
    }
    return order;
  }

  /** Menerapkan aksi dan menyimpannya; undefined bila kalah cepat dengan perubahan lain. */
  async function apply(order: Order, action: OrderAction): Promise<Order | undefined> {
    const now = clock();
    const result = applyAction(order, action, now);
    const saved = await repository.save(result.order, result.events, now);
    return saved ? { ...result.order, version: order.version + 1 } : undefined;
  }

  async function offer(pickupDate: string) {
    try {
      return await catalog.availability(pickupDate);
    } catch (error) {
      if (error instanceof CatalogRejected) {
        throw new OrderError('NOT_AVAILABLE', error.message);
      }
      throw error;
    }
  }

  /** Satu pesanan yang gagal tidak boleh menghentikan job untuk pesanan lain. */
  async function isolated(orderId: string, work: () => Promise<unknown>): Promise<void> {
    try {
      await work();
    } catch (error) {
      onJobError(orderId, error);
    }
  }

  /** Langkah saga: minta reservasi dengan kunci orderId. Aman diulang. */
  async function attemptReservation(order: Order): Promise<Order> {
    let action: OrderAction;
    try {
      const outcome = await catalog.reserve({
        orderId: order.id,
        pickupDate: order.pickupDate,
        items: order.items.map(({ productId, quantity }) => ({ productId, quantity })),
      });
      action = { type: outcome === 'reserved' ? 'reserved' : 'reject' };
    } catch (error) {
      if (error instanceof CatalogUnavailable) {
        await repository.recordAttempt(order.id, clock());
        return order;
      }
      if (!(error instanceof CatalogRejected)) throw error;
      action = { type: 'reject' };
    }
    return (await apply(order, action)) ?? load(order.id);
  }

  return {
    async createDraft(
      buyerId: string,
      request: CreateDraftRequest,
      idempotencyKey?: string,
    ): Promise<Order> {
      const quantities = new Map<string, number>();
      for (const { productId, quantity } of request.items) {
        quantities.set(productId, (quantities.get(productId) ?? 0) + quantity);
      }
      const { items: offered } = await offer(request.pickupDate);
      const lines = [...quantities].map(([productId, quantity]) => {
        const product = offered.find((o) => o.productId === productId);
        if (!product) throw new OrderError('NOT_AVAILABLE', `Produk ${productId} tidak dijual`);
        if (product.available < quantity) {
          throw new OrderError(
            'NOT_AVAILABLE',
            product.reason === 'LEAD_TIME'
              ? `${product.name} tidak bisa untuk tanggal itu (terlalu mepet)`
              : product.reason === 'ONLY_TODAY'
                ? `${product.name} hanya bisa diambil hari ini`
                : `${product.name} tersisa ${String(product.available)}`,
          );
        }
        return { product, quantity };
      });
      const kinds = new Set(lines.map((l) => l.product.kind));
      const [kind] = kinds;
      if (kinds.size !== 1 || !kind) {
        throw new OrderError('NOT_AVAILABLE', 'Produk siap dan pre-order harus dipesan terpisah');
      }
      const draft = createDraft(
        {
          id: randomUUID(),
          code: await repository.nextCode(),
          buyerId,
          pickupDate: request.pickupDate,
          kind,
          items: lines.map(({ product, quantity }) => ({
            productId: product.productId,
            name: product.name,
            unitPrice: product.priceRupiah,
            quantity,
          })),
        },
        clock(),
      );
      return repository.insert(draft, idempotencyKey);
    },

    get: (id: string, buyerId: string): Promise<Order> => load(id, buyerId),
    listByBuyer: (buyerId: string): Promise<Order[]> => repository.listByBuyer(buyerId),
    listForSeller: (buyerId?: string): Promise<Order[]> => repository.listRecent(buyerId),
    getForSeller: (id: string): Promise<Order> => load(id),

    async confirm(id: string, buyerId: string, buyerName: string): Promise<Order> {
      const order = await load(id, buyerId);
      if (['reserving', 'awaiting_payment', 'confirmed'].includes(order.status)) return order;

      if (order.status === 'draft') {
        const { items: offered } = await offer(order.pickupDate);
        const changed = order.items.some(
          (item) =>
            offered.find((o) => o.productId === item.productId)?.priceRupiah !== item.unitPrice,
        );
        if (changed) {
          await apply(order, { type: 'cancel_by_buyer' });
          throw new OrderError('PRICE_CHANGED', 'Harga berubah, silakan buat pesanan baru');
        }
      }
      const reserving = await apply(order, { type: 'confirm', buyerName });
      // Kalah cepat: permintaan lain sedang menjalankan saga untuk pesanan ini.
      if (!reserving) return load(id, buyerId);
      return attemptReservation(reserving);
    },

    async pay(id: string, buyerId: string): Promise<Order> {
      const order = await load(id, buyerId);
      if (order.status === 'confirmed') return order;
      return (await apply(order, { type: 'pay' })) ?? load(id, buyerId);
    },

    async cancel(id: string, buyerId: string): Promise<Order> {
      const order = await load(id, buyerId);
      if (order.status === 'cancelled') return order;
      const cancelled = await apply(order, { type: 'cancel_by_buyer' });
      if (!cancelled) throw new OrderError('CONFLICT', 'Pesanan baru saja berubah, coba lagi');
      return cancelled;
    },

    async sellerAction(id: string, action: SellerAction): Promise<Order> {
      const updated = await apply(await load(id), { type: action });
      if (!updated) throw new OrderError('CONFLICT', 'Pesanan baru saja berubah, coba lagi');
      return updated;
    },

    /** Job: lanjutkan saga yang terhenti (mis. service mati sebelum menerima jawaban). */
    async recoverReservations(): Promise<void> {
      const stuck = await repository.findStuck(new Date(clock().getTime() - STUCK_AFTER_MS));
      for (const { order, attempts } of stuck) {
        await isolated(order.id, async () => {
          // Menyerah: order.rejected membuat catalog melepas apa pun yang mungkin sempat ditahan.
          if (attempts >= MAX_ATTEMPTS) await apply(order, { type: 'reject' });
          else await attemptReservation(order);
        });
      }
    },

    /** Job demo: data pesanan selesai disimpan seminggu. */
    purgeOld: (): Promise<number> =>
      repository.purgeFinishedBefore(new Date(clock().getTime() - 7 * 86_400_000)),

    /** Job: kedaluwarsakan draft dan pesanan yang tidak dibayar. */
    async expireDue(): Promise<void> {
      for (const order of await repository.findDue(clock())) {
        await isolated(order.id, () => apply(order, { type: 'expire' }));
      }
    },
  };
}

export type OrderService = ReturnType<typeof createOrderService>;
