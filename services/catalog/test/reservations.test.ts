import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { migrate } from '@toko/platform';
import { createTestDatabase, type TestDatabase } from '@toko/platform/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createCatalogService, type CatalogService } from '../src/application/catalog-service.js';
import type { Product } from '../src/domain/product.js';
import { postgresCatalogRepository } from '../src/infrastructure/db/postgres-catalog-repository.js';

const migrations = fileURLToPath(new URL('../migrations', import.meta.url));
// 2026-11-29 10:00 di Jakarta
const clock = () => new Date('2026-11-29T03:00:00Z');
const TODAY = '2026-11-29';
const LATER = '2026-12-05';

const base = { description: '', priceRupiah: 1000, active: true };
const brownies: Product = {
  ...base,
  id: 'brownies',
  name: 'Brownies',
  kind: 'preorder',
  leadDays: 2,
  dailyCapacity: 5,
};
const lapis: Product = { ...brownies, id: 'lapis', name: 'Lapis', dailyCapacity: 50 };
const nastar: Product = {
  ...base,
  id: 'nastar',
  name: 'Nastar',
  kind: 'ready',
  leadDays: 0,
  dailyCapacity: 0,
};

let db: TestDatabase;
let catalog: CatalogService;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool, migrations);
  catalog = createCatalogService({ repository: postgresCatalogRepository(db.pool), clock });
});
afterAll(() => db.drop());
beforeEach(async () => {
  await db.pool.query('TRUNCATE reservations, daily_capacity, products');
  for (const product of [brownies, lapis, nastar]) await catalog.createProduct(product);
  await catalog.setStock('nastar', 3);
});

const reserve = (orderId: string, productId: string, quantity: number, date = LATER) =>
  catalog.reserve({ orderId, pickupDate: date, items: [{ productId, quantity }] });
const left = async (productId: string, date = LATER) =>
  (await catalog.availability(date)).items.find((i) => i.productId === productId)?.available;

describe('reserve', () => {
  it('holds preorder capacity for the pickup date only', async () => {
    await expect(reserve(randomUUID(), 'brownies', 3)).resolves.toBe('reserved');
    await expect(left('brownies')).resolves.toBe(2);
    await expect(left('brownies', '2026-12-06')).resolves.toBe(5);
  });

  it('lets only what fits win the race for the last slots', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => reserve(randomUUID(), 'brownies', 1)),
    );
    expect(results.filter((r) => r === 'reserved')).toHaveLength(5);
    expect(results.filter((r) => r === 'insufficient')).toHaveLength(15);
    await expect(left('brownies')).resolves.toBe(0);
  });

  it('never oversells ready stock under concurrency', async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, () => reserve(randomUUID(), 'nastar', 1, TODAY)),
    );
    expect(results.filter((r) => r === 'reserved')).toHaveLength(3);
    await expect(left('nastar', TODAY)).resolves.toBe(0);
  });

  it('holds nothing when one of several items does not fit', async () => {
    const outcome = await catalog.reserve({
      orderId: randomUUID(),
      pickupDate: LATER,
      items: [
        { productId: 'lapis', quantity: 2 },
        { productId: 'brownies', quantity: 6 },
      ],
    });
    expect(outcome).toBe('insufficient');
    await expect(left('lapis')).resolves.toBe(50);
  });

  it('counts a repeated request once, even when sent concurrently', async () => {
    const id = randomUUID();
    const results = await Promise.all(Array.from({ length: 8 }, () => reserve(id, 'brownies', 2)));
    expect(new Set(results)).toEqual(new Set(['reserved']));
    await expect(left('brownies')).resolves.toBe(3);
  });

  it('refuses the same order id with different contents', async () => {
    const id = randomUUID();
    await reserve(id, 'brownies', 1);
    await expect(reserve(id, 'brownies', 2)).rejects.toMatchObject({
      code: 'RESERVATION_CONFLICT',
    });
  });

  it('does not deadlock when two orders list products in opposite order', async () => {
    const pair = (a: string, b: string) =>
      catalog.reserve({
        orderId: randomUUID(),
        pickupDate: LATER,
        items: [
          { productId: a, quantity: 1 },
          { productId: b, quantity: 1 },
        ],
      });
    const runs = Array.from({ length: 10 }, (_, i) =>
      i % 2 ? pair('lapis', 'brownies') : pair('brownies', 'lapis'),
    );
    await expect(Promise.all(runs)).resolves.toHaveLength(10);
  });

  it('applies the pickup rules', async () => {
    await expect(reserve(randomUUID(), 'brownies', 1, TODAY)).rejects.toMatchObject({
      code: 'LEAD_TIME',
    });
  });
});

describe('release and commit', () => {
  it('gives capacity back once', async () => {
    const id = randomUUID();
    await reserve(id, 'brownies', 3);
    await catalog.release(id);
    await catalog.release(id);
    await expect(left('brownies')).resolves.toBe(5);
  });

  it('rejects a reservation that arrives after its release', async () => {
    const id = randomUUID();
    await catalog.release(id);
    await expect(reserve(id, 'brownies', 1)).resolves.toBe('released');
    await expect(left('brownies')).resolves.toBe(5);
  });

  it('turns a held reservation into permanent stock reduction', async () => {
    const id = randomUUID();
    await reserve(id, 'nastar', 2, TODAY);
    await catalog.commit(id);
    await catalog.commit(id);
    const row = await db.pool.query(
      "SELECT stock_on_hand, stock_reserved FROM products WHERE id = 'nastar'",
    );
    expect(row.rows[0]).toEqual({ stock_on_hand: 1, stock_reserved: 0 });
    await expect(catalog.release(id)).rejects.toMatchObject({ code: 'RESERVATION_CONFLICT' });
  });

  it('cannot commit what was never reserved', async () => {
    await expect(catalog.commit(randomUUID())).rejects.toMatchObject({
      code: 'RESERVATION_NOT_FOUND',
    });
  });
});

describe('administration', () => {
  it('cannot lower stock or capacity below what is already reserved', async () => {
    await reserve(randomUUID(), 'nastar', 2, TODAY);
    await reserve(randomUUID(), 'brownies', 3);
    await expect(catalog.setStock('nastar', 1)).rejects.toMatchObject({ code: 'BELOW_RESERVED' });
    await expect(catalog.setCapacity('brownies', LATER, 2)).rejects.toMatchObject({
      code: 'BELOW_RESERVED',
    });
    await catalog.setCapacity('brownies', LATER, 3);
    await expect(left('brownies')).resolves.toBe(0);
  });

  it('refuses stock on preorder products and capacity on ready ones', async () => {
    await expect(catalog.setStock('brownies', 1)).rejects.toMatchObject({ code: 'WRONG_KIND' });
    await expect(catalog.setCapacity('nastar', LATER, 1)).rejects.toMatchObject({
      code: 'WRONG_KIND',
    });
  });

  it('refuses a duplicate product id', async () => {
    await expect(catalog.createProduct(nastar)).rejects.toMatchObject({ code: 'PRODUCT_EXISTS' });
  });

  it('explains why something is unavailable', async () => {
    const today = await catalog.availability(TODAY);
    expect(today.items.find((i) => i.productId === 'brownies')).toMatchObject({
      available: 0,
      reason: 'LEAD_TIME',
    });
    const later = await catalog.availability(LATER);
    expect(later.items.find((i) => i.productId === 'nastar')).toMatchObject({
      available: 0,
      reason: 'ONLY_TODAY',
      availableToday: 3,
    });
  });

  it('says a sold-out ready product is sold out for any date, not just "today only"', async () => {
    await catalog.setStock('nastar', 0);
    for (const date of [TODAY, LATER]) {
      expect(
        (await catalog.availability(date)).items.find((i) => i.productId === 'nastar'),
      ).toMatchObject({ available: 0, reason: 'SOLD_OUT', availableToday: 0 });
    }
  });
});
