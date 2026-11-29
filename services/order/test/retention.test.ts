import { fileURLToPath } from 'node:url';
import { migrate } from '@toko/platform';
import { createTestDatabase, type TestDatabase } from '@toko/platform/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createOrderService } from '../src/application/order-service.js';
import { postgresOrderRepository } from '../src/infrastructure/postgres-order-repository.js';
import { FakeCatalog } from './fake-catalog.js';

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool, fileURLToPath(new URL('../migrations', import.meta.url)));
});
afterAll(() => db.drop());

describe('demo retention', () => {
  it('removes finished orders older than a week and keeps open ones', async () => {
    let now = new Date('2026-11-01T03:00:00Z');
    const orders = createOrderService({
      repository: postgresOrderRepository(db.pool),
      catalog: new FakeCatalog(),
      clock: () => now,
    });
    const request = { pickupDate: '2026-11-05', items: [{ productId: 'brownies', quantity: 1 }] };
    const finished = await orders.createDraft('buyer-1', request);
    await orders.cancel(finished.id, 'buyer-1');
    const open = await orders.createDraft('buyer-1', request);
    await orders.confirm(open.id, 'buyer-1', 'Sari');
    await orders.pay(open.id, 'buyer-1');

    now = new Date('2026-11-09T03:00:00Z');
    await expect(orders.purgeOld()).resolves.toBe(1);
    await expect(orders.get(open.id, 'buyer-1')).resolves.toMatchObject({ status: 'confirmed' });
    await expect(orders.get(finished.id, 'buyer-1')).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
  });
});
