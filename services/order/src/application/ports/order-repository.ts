import type { DomainEvent, Order } from '../../domain/order.js';

export interface OrderRepository {
  nextCode(): Promise<string>;
  /** Bila (buyerId, key) sudah ada, mengembalikan pesanan yang lama. */
  insert(order: Order, idempotencyKey: string | undefined): Promise<Order>;
  find(id: string): Promise<Order | undefined>;
  /** Menyimpan pesanan dan event-nya secara atomik. false bila versinya sudah basi. */
  save(order: Order, events: readonly DomainEvent[], now: Date): Promise<boolean>;
  listByBuyer(buyerId: string): Promise<Order[]>;
  listRecent(buyerId?: string): Promise<Order[]>;
  findDue(now: Date): Promise<Order[]>;
  /** Pesanan 'reserving' yang tidak berubah sejak waktu tersebut. */
  findStuck(before: Date): Promise<{ order: Order; attempts: number }[]>;
  recordAttempt(id: string, now: Date): Promise<void>;
  /** Menghapus pesanan berstatus akhir yang lebih tua dari batas; mengembalikan jumlahnya. */
  purgeFinishedBefore(before: Date): Promise<number>;
}
