export type ProductKind = 'ready' | 'preorder';

export interface Product {
  id: string;
  name: string;
  description: string;
  priceRupiah: number;
  kind: ProductKind;
  /** Pre-order minimal H-1; produk siap selalu 0. */
  leadDays: number;
  /** Kapasitas produksi bawaan per hari; hanya berarti untuk pre-order. */
  dailyCapacity: number;
  active: boolean;
}

export interface OrderLine {
  productId: string;
  quantity: number;
}
