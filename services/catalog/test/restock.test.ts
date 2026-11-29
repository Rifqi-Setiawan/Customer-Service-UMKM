import { fileURLToPath } from 'node:url';
import { migrate } from '@toko/platform';
import { createTestDatabase, type TestDatabase } from '@toko/platform/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCatalogService } from '../src/application/catalog-service.js';
import { postgresCatalogRepository } from '../src/infrastructure/db/postgres-catalog-repository.js';
import { restockDemo, seedDemoProducts } from '../src/infrastructure/seed.js';

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool, fileURLToPath(new URL('../migrations', import.meta.url)));
});
afterAll(() => db.drop());

describe('daily demo restock', () => {
  it('puts ready stock back to the demo amount, keeping what is already reserved', async () => {
    const catalog = createCatalogService({
      repository: postgresCatalogRepository(db.pool),
      clock: () => new Date('2026-11-29T03:00:00Z'),
    });
    await seedDemoProducts(catalog);
    await catalog.reserve({
      orderId: '00000000-0000-4000-8000-0000000000cc',
      pickupDate: '2026-11-29',
      items: [{ productId: 'nastar', quantity: 2 }],
    });
    await catalog.setStock('nastar', 2);
    await restockDemo(catalog);
    const nastar = (await catalog.availability('2026-11-29')).items.find(
      (i) => i.productId === 'nastar',
    );
    expect(nastar?.available).toBe(12);
  });
});
