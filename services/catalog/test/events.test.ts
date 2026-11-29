import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { migrate, newEvent } from '@toko/platform';
import { createTestDatabase, type TestDatabase } from '@toko/platform/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createCatalogService, type CatalogService } from '../src/application/catalog-service.js';
import { postgresCatalogRepository } from '../src/infrastructure/db/postgres-catalog-repository.js';
import { handleOrderEvent, ORDER_EVENTS } from '../src/interface/events/order-events.js';

let db: TestDatabase;
let catalog: CatalogService;
const TODAY = '2026-11-29';

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool, fileURLToPath(new URL('../migrations', import.meta.url)));
  catalog = createCatalogService({
    repository: postgresCatalogRepository(db.pool),
    clock: () => new Date('2026-11-29T03:00:00Z'),
  });
});
afterAll(() => db.drop());
beforeEach(async () => {
  await db.pool.query('TRUNCATE reservations, daily_capacity, products, outbox');
  await catalog.createProduct({
    id: 'nastar',
    name: 'Nastar',
    description: '',
    priceRupiah: 1000,
    kind: 'ready',
    leadDays: 0,
    dailyCapacity: 0,
    active: true,
  });
  await catalog.setStock('nastar', 5);
});

const stock = async () =>
  (
    await db.pool.query<{ on_hand: number; reserved: number }>(
      'SELECT stock_on_hand AS on_hand, stock_reserved AS reserved FROM products',
    )
  ).rows[0];

async function held(): Promise<string> {
  const orderId = randomUUID();
  await catalog.reserve({
    orderId,
    pickupDate: TODAY,
    items: [{ productId: 'nastar', quantity: 2 }],
  });
  return orderId;
}
const send = (type: string, orderId: string, releaseStock = true) =>
  handleOrderEvent(
    catalog,
    newEvent(type, { orderId, code: 'K1', buyerId: 'b', status: 'x', releaseStock }),
  );

describe('order events', () => {
  it.each(['order.expired', 'order.rejected', 'order.cancelled'])(
    '%s releases the stock, also when delivered twice',
    async (type) => {
      const id = await held();
      await send(type, id);
      await send(type, id);
      expect(await stock()).toEqual({ on_hand: 5, reserved: 0 });
    },
  );

  it('keeps the stock when production had already started', async () => {
    const id = await held();
    await send('order.cancelled', id, false);
    expect(await stock()).toEqual({ on_hand: 5, reserved: 2 });
  });

  it('consumes the stock on completion', async () => {
    const id = await held();
    await send('order.completed', id);
    await send('order.completed', id);
    expect(await stock()).toEqual({ on_hand: 3, reserved: 0 });
  });

  it('subscribes to exactly the events it handles', () => {
    expect(ORDER_EVENTS).toEqual([
      'order.expired',
      'order.rejected',
      'order.cancelled',
      'order.completed',
    ]);
  });

  it('records product changes in the outbox', async () => {
    const result = await db.pool.query<{ type: string; id: string }>(
      "SELECT envelope->>'type' AS type, envelope->'data'->>'id' AS id FROM outbox",
    );
    expect(result.rows).toEqual([{ type: 'product.updated', id: 'nastar' }]);
  });
});
