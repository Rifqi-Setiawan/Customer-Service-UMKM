import type { OrderLine, Product } from '../../domain/product.js';

export interface ProductRecord extends Product {
  stockOnHand: number;
  stockReserved: number;
}

export interface Reservation {
  orderId: string;
  status: 'held' | 'released' | 'committed';
  pickupDate: string | null;
  fingerprint: string | null;
  items: OrderLine[];
}

/** Operasi di dalam satu transaksi database. */
export interface CatalogTransaction {
  findProducts(ids: readonly string[]): Promise<ProductRecord[]>;
  /** false bila orderId sudah ada. Pemanggil bersamaan menunggu transaksi yang lebih dulu. */
  insertReservation(reservation: Reservation): Promise<boolean>;
  /** Mengunci barisnya sampai transaksi selesai. */
  lockReservation(orderId: string): Promise<Reservation | undefined>;
  setReservationStatus(orderId: string, status: Reservation['status']): Promise<void>;
  /** Update bersyarat: false bila sisa tidak cukup. */
  holdStock(productId: string, quantity: number): Promise<boolean>;
  holdCapacity(productId: string, date: string, quantity: number): Promise<boolean>;
  releaseStock(productId: string, quantity: number): Promise<void>;
  releaseCapacity(productId: string, date: string, quantity: number): Promise<void>;
  consumeStock(productId: string, quantity: number): Promise<void>;
}

export interface CatalogRepository {
  /** Rollback bila work melempar. */
  transaction<T>(work: (tx: CatalogTransaction) => Promise<T>): Promise<T>;
  listProducts(): Promise<ProductRecord[]>;
  findProduct(id: string): Promise<ProductRecord | undefined>;
  capacityOn(date: string): Promise<Map<string, { capacity: number; reserved: number }>>;
  insertProduct(product: Product): Promise<boolean>;
  updateProduct(product: Product): Promise<void>;
  /** false bila nilainya di bawah jumlah yang sudah direservasi. */
  setStock(productId: string, onHand: number): Promise<boolean>;
  setCapacity(productId: string, date: string, capacity: number): Promise<boolean>;
}
