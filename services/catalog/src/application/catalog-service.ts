import { addDays, isCalendarDate, todayInJakarta } from '../domain/calendar.js';
import { DomainError } from '../domain/errors.js';
import { checkOrderable, normalizeItems } from '../domain/pickup-rules.js';
import type { OrderLine, Product } from '../domain/product.js';
import type {
  CatalogRepository,
  CatalogTransaction,
  ProductRecord,
  Reservation,
} from './ports/catalog-repository.js';

export type ReserveOutcome = 'reserved' | 'insufficient' | 'released';

export interface AvailabilityItem {
  productId: string;
  name: string;
  kind: Product['kind'];
  priceRupiah: number;
  available: number;
  reason: 'ONLY_TODAY' | 'LEAD_TIME' | 'SOLD_OUT' | null;
  /** Produk siap: sisa stok hari ini, apa pun tanggal yang ditanya. Pre-order: null. */
  availableToday: number | null;
}

/** Dilempar untuk membatalkan transaksi saat salah satu item tidak cukup. */
class Insufficient extends Error {}

const fingerprintOf = (pickupDate: string, items: readonly OrderLine[]): string =>
  JSON.stringify([pickupDate, items.map((i) => [i.productId, i.quantity])]);

export function createCatalogService(deps: { repository: CatalogRepository; clock: () => Date }) {
  const { repository, clock } = deps;

  async function existingProduct(id: string): Promise<ProductRecord> {
    const product = await repository.findProduct(id);
    if (!product) throw new DomainError('PRODUCT_NOT_FOUND', `Produk ${id} tidak ada`);
    return product;
  }

  function replay(existing: Reservation, fingerprint: string): ReserveOutcome {
    if (existing.status === 'released') return 'released';
    if (existing.fingerprint !== fingerprint) {
      throw new DomainError('RESERVATION_CONFLICT', 'orderId sudah dipakai untuk isi berbeda');
    }
    return 'reserved';
  }

  async function hold(
    tx: CatalogTransaction,
    pickupDate: string,
    items: readonly OrderLine[],
  ): Promise<void> {
    const products = await tx.findProducts(items.map((i) => i.productId));
    checkOrderable(products, items, pickupDate, todayInJakarta(clock()));
    const kinds = new Map(products.map((p) => [p.id, p.kind]));
    for (const { productId, quantity } of items) {
      const held =
        kinds.get(productId) === 'ready'
          ? await tx.holdStock(productId, quantity)
          : await tx.holdCapacity(productId, pickupDate, quantity);
      if (!held) throw new Insufficient();
    }
  }

  /** Mengembalikan atau menghabiskan apa yang ditahan sebuah reservasi. */
  async function settle(
    tx: CatalogTransaction,
    reservation: Reservation,
    action: 'release' | 'consume',
  ): Promise<void> {
    const products = await tx.findProducts(reservation.items.map((i) => i.productId));
    const kinds = new Map(products.map((p) => [p.id, p.kind]));
    for (const { productId, quantity } of reservation.items) {
      if (kinds.get(productId) === 'ready') {
        if (action === 'release') await tx.releaseStock(productId, quantity);
        else await tx.consumeStock(productId, quantity);
      } else if (action === 'release' && reservation.pickupDate) {
        // Slot produksi yang sudah dipakai tidak dikembalikan saat commit.
        await tx.releaseCapacity(productId, reservation.pickupDate, quantity);
      }
    }
  }

  return {
    listProducts: (): Promise<ProductRecord[]> => repository.listProducts(),
    getProduct: existingProduct,

    async reserve(request: {
      orderId: string;
      pickupDate: string;
      items: readonly OrderLine[];
    }): Promise<ReserveOutcome> {
      const items = normalizeItems(request.items);
      const fingerprint = fingerprintOf(request.pickupDate, items);
      try {
        return await repository.transaction(async (tx) => {
          const claimed = await tx.insertReservation({
            orderId: request.orderId,
            status: 'held',
            pickupDate: request.pickupDate,
            fingerprint,
            items,
          });
          if (!claimed) {
            // Permintaan ulang dijawab sama, walau tanggalnya kini sudah tidak boleh dipesan.
            const existing = await tx.lockReservation(request.orderId);
            if (!existing) throw new Error('reservation disappeared');
            return replay(existing, fingerprint);
          }
          await hold(tx, request.pickupDate, items);
          return 'reserved';
        });
      } catch (error) {
        if (error instanceof Insufficient) return 'insufficient';
        throw error;
      }
    },

    release(orderId: string): Promise<void> {
      return repository.transaction(async (tx) => {
        // Belum ada reservasi: catat penanda supaya permintaan reservasi yang terlambat ditolak.
        const tombstoned = await tx.insertReservation({
          orderId,
          status: 'released',
          pickupDate: null,
          fingerprint: null,
          items: [],
        });
        if (tombstoned) return;
        const reservation = await tx.lockReservation(orderId);
        if (!reservation || reservation.status === 'released') return;
        if (reservation.status === 'committed') {
          throw new DomainError('RESERVATION_CONFLICT', 'Reservasi sudah selesai');
        }
        await settle(tx, reservation, 'release');
        await tx.setReservationStatus(orderId, 'released');
      });
    },

    commit(orderId: string): Promise<void> {
      return repository.transaction(async (tx) => {
        const reservation = await tx.lockReservation(orderId);
        if (!reservation) {
          throw new DomainError('RESERVATION_NOT_FOUND', 'Reservasi tidak ada');
        }
        if (reservation.status === 'committed') return;
        if (reservation.status === 'released') {
          throw new DomainError('RESERVATION_CONFLICT', 'Reservasi sudah dilepas');
        }
        await settle(tx, reservation, 'consume');
        await tx.setReservationStatus(orderId, 'committed');
      });
    },

    async availability(date: string): Promise<{ date: string; items: AvailabilityItem[] }> {
      if (!isCalendarDate(date)) throw new DomainError('INVALID_DATE', 'Tanggal tidak valid');
      const today = todayInJakarta(clock());
      if (date < today) throw new DomainError('PAST_DATE', 'Tanggal sudah lewat');
      const [products, capacity] = await Promise.all([
        repository.listProducts(),
        repository.capacityOn(date),
      ]);
      const items = products
        .filter((p) => p.active)
        .map((p): AvailabilityItem => {
          const base = {
            productId: p.id,
            name: p.name,
            kind: p.kind,
            priceRupiah: p.priceRupiah,
          };
          if (p.kind === 'ready') {
            const stock = Math.max(0, p.stockOnHand - p.stockReserved);
            // Produk siap yang habis tidak bisa didapat di tanggal mana pun, jadi "habis" lebih
            // penting daripada "hanya hari ini"; pembeli tidak perlu dioper ke hari ini dulu.
            if (stock === 0)
              return { ...base, available: 0, reason: 'SOLD_OUT', availableToday: 0 };
            if (date !== today) {
              return { ...base, available: 0, reason: 'ONLY_TODAY', availableToday: stock };
            }
            return { ...base, available: stock, reason: null, availableToday: stock };
          }
          if (date < addDays(today, p.leadDays)) {
            return { ...base, available: 0, reason: 'LEAD_TIME', availableToday: null };
          }
          const slot = capacity.get(p.id);
          const available = Math.max(
            0,
            (slot?.capacity ?? p.dailyCapacity) - (slot?.reserved ?? 0),
          );
          return {
            ...base,
            available,
            reason: available > 0 ? null : 'SOLD_OUT',
            availableToday: null,
          };
        });
      return { date, items };
    },

    async createProduct(product: Product): Promise<void> {
      if (!(await repository.insertProduct(product))) {
        throw new DomainError('PRODUCT_EXISTS', `Produk ${product.id} sudah ada`);
      }
    },

    async updateProduct(product: Product): Promise<void> {
      const current = await existingProduct(product.id);
      // Mengubah jenis akan membuat reservasi yang ada tidak bisa dikembalikan dengan benar.
      if (current.kind !== product.kind) {
        throw new DomainError('WRONG_KIND', 'Jenis produk tidak bisa diubah');
      }
      await repository.updateProduct(product);
    },

    async setStock(productId: string, onHand: number): Promise<void> {
      const product = await existingProduct(productId);
      if (product.kind !== 'ready') {
        throw new DomainError('WRONG_KIND', 'Stok hanya untuk produk siap');
      }
      if (!(await repository.setStock(productId, onHand))) {
        throw new DomainError('BELOW_RESERVED', 'Stok di bawah jumlah yang sudah dipesan');
      }
    },

    async setCapacity(productId: string, date: string, capacity: number): Promise<void> {
      if (!isCalendarDate(date)) throw new DomainError('INVALID_DATE', 'Tanggal tidak valid');
      const product = await existingProduct(productId);
      if (product.kind !== 'preorder') {
        throw new DomainError('WRONG_KIND', 'Kapasitas hanya untuk pre-order');
      }
      if (!(await repository.setCapacity(productId, date, capacity))) {
        throw new DomainError('BELOW_RESERVED', 'Kapasitas di bawah jumlah yang sudah dipesan');
      }
    },
  };
}

export type CatalogService = ReturnType<typeof createCatalogService>;
