import { addDays, isCalendarDate } from './calendar.js';
import { DomainError } from './errors.js';
import type { OrderLine, Product } from './product.js';

export const MAX_QUANTITY = 100;

/**
 * Menggabungkan baris ganda dan mengurutkan per produk. Urutan yang tetap membuat transaksi
 * yang bersamaan mengunci baris dalam urutan sama, sehingga tidak saling deadlock.
 */
export function normalizeItems(items: readonly OrderLine[]): OrderLine[] {
  if (items.length === 0) throw new DomainError('INVALID_QUANTITY', 'Pesanan kosong');
  const totals = new Map<string, number>();
  for (const { productId, quantity } of items) {
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new DomainError('INVALID_QUANTITY', 'Jumlah harus bilangan bulat positif');
    }
    totals.set(productId, (totals.get(productId) ?? 0) + quantity);
  }
  return [...totals]
    .map(([productId, quantity]) => {
      if (quantity > MAX_QUANTITY) {
        throw new DomainError('INVALID_QUANTITY', `Maksimal ${String(MAX_QUANTITY)} per produk`);
      }
      return { productId, quantity };
    })
    .sort((a, b) => (a.productId < b.productId ? -1 : 1));
}

export function checkOrderable(
  products: readonly Product[],
  items: readonly OrderLine[],
  pickupDate: string,
  today: string,
): void {
  if (!isCalendarDate(pickupDate)) throw new DomainError('INVALID_DATE', 'Tanggal tidak valid');
  if (pickupDate < today) throw new DomainError('PAST_DATE', 'Tanggal sudah lewat');

  const byId = new Map(products.map((p) => [p.id, p]));
  const ordered = items.map(({ productId }) => {
    const product = byId.get(productId);
    if (!product) throw new DomainError('PRODUCT_NOT_FOUND', `Produk ${productId} tidak ada`);
    if (!product.active) {
      throw new DomainError('PRODUCT_INACTIVE', `${product.name} sedang tidak dijual`);
    }
    return product;
  });

  if (new Set(ordered.map((p) => p.kind)).size > 1) {
    throw new DomainError('MIXED_KINDS', 'Produk siap dan pre-order harus dipesan terpisah');
  }
  for (const product of ordered) {
    if (product.kind === 'ready' && pickupDate !== today) {
      throw new DomainError('READY_ONLY_TODAY', `${product.name} hanya bisa diambil hari ini`);
    }
    if (product.kind === 'preorder' && pickupDate < addDays(today, product.leadDays)) {
      throw new DomainError(
        'LEAD_TIME',
        `${product.name} harus dipesan minimal H-${String(product.leadDays)}`,
      );
    }
  }
}
