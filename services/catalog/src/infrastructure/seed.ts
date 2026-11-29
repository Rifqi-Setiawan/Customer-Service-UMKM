import type { CatalogService } from '../application/catalog-service.js';
import { DomainError } from '../domain/errors.js';
import type { Product } from '../domain/product.js';

type Seed = Product & { stock?: number };

const preorder = (
  id: string,
  name: string,
  priceRupiah: number,
  leadDays: number,
  dailyCapacity: number,
  description: string,
): Seed => ({
  id,
  name,
  description,
  priceRupiah,
  kind: 'preorder',
  leadDays,
  dailyCapacity,
  active: true,
});

const ready = (
  id: string,
  name: string,
  priceRupiah: number,
  stock: number,
  description: string,
): Seed => ({
  id,
  name,
  description,
  priceRupiah,
  kind: 'ready',
  leadDays: 0,
  dailyCapacity: 0,
  active: true,
  stock,
});

/** Data contoh toko fiktif "Dapur Manis". */
export const DEMO_PRODUCTS: readonly Seed[] = [
  preorder(
    'brownies-panggang',
    'Brownies Panggang',
    70_000,
    2,
    8,
    'Brownies cokelat 20x20 cm, topping almond. Tahan 3 hari suhu ruang, 7 hari di kulkas. Mengandung telur, susu, gluten, kacang.',
  ),
  preorder(
    'bolu-pandan',
    'Bolu Pandan',
    55_000,
    1,
    10,
    'Bolu pandan santan ukuran loyang 22 cm. Tahan 2 hari suhu ruang. Mengandung telur dan gluten.',
  ),
  preorder(
    'lapis-legit',
    'Lapis Legit',
    275_000,
    3,
    3,
    'Lapis legit mentega 20x10 cm berbumbu spekuk. Tahan 7 hari suhu ruang. Mengandung telur, susu, gluten.',
  ),
  ready(
    'nastar',
    'Nastar Nanas',
    95_000,
    12,
    'Toples 500 gram, selai nanas buatan sendiri. Tahan 1 bulan. Mengandung telur, susu, gluten.',
  ),
  ready(
    'kastengel',
    'Kastengel Keju',
    100_000,
    8,
    'Toples 500 gram dengan keju edam. Tahan 1 bulan. Mengandung telur, susu, gluten.',
  ),
  ready(
    'putri-salju',
    'Putri Salju',
    85_000,
    0,
    'Toples 500 gram berbalut gula halus. Tahan 3 minggu. Mengandung susu, gluten, kacang mete.',
  ),
];

/** Reset harian demo: stok produk siap kembali ke jumlah awal, di atas yang sudah dipesan. */
export async function restockDemo(catalog: CatalogService): Promise<void> {
  const current = new Map((await catalog.listProducts()).map((p) => [p.id, p]));
  for (const { id, stock } of DEMO_PRODUCTS) {
    const product = current.get(id);
    if (stock === undefined || product?.kind !== 'ready') continue;
    await catalog.setStock(id, stock + product.stockReserved);
  }
}

/** Hanya menambah yang belum ada, jadi aman dijalankan tiap kali deploy. */
export async function seedDemoProducts(catalog: CatalogService): Promise<void> {
  for (const { stock, ...product } of DEMO_PRODUCTS) {
    try {
      await catalog.createProduct(product);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'PRODUCT_EXISTS') continue;
      throw error;
    }
    if (stock !== undefined) await catalog.setStock(product.id, stock);
  }
}
