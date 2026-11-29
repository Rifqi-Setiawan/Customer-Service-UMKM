import { fileURLToPath } from 'node:url';
import { migrate } from '@toko/platform';
import { createTestDatabase, type TestDatabase } from '@toko/platform/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createOrderService } from '../src/application/order-service.js';
import { postgresOrderRepository } from '../src/infrastructure/postgres-order-repository.js';
import { FakeCatalog } from './fake-catalog.js';

let db: TestDatabase;
let catalog: FakeCatalog;
let now: Date;

const service = () =>
  createOrderService({ repository: postgresOrderRepository(db.pool), catalog, clock: () => now });
const advance = (seconds: number) => {
  now = new Date(now.getTime() + seconds * 1000);
};
const events = async () =>
  (
    await db.pool.query<{ type: string }>(
      "SELECT envelope->>'type' AS type FROM outbox ORDER BY seq",
    )
  ).rows.map((r) => r.type);
const request = { pickupDate: '2026-12-05', items: [{ productId: 'brownies', quantity: 2 }] };

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool, fileURLToPath(new URL('../migrations', import.meta.url)));
});
afterAll(() => db.drop());
beforeEach(async () => {
  await db.pool.query('TRUNCATE orders, outbox');
  catalog = new FakeCatalog();
  now = new Date('2026-11-29T03:00:00Z');
});

describe('drafting', () => {
  it('locks the price and does not hold stock', async () => {
    const order = await service().createDraft('buyer-1', request);
    expect(order).toMatchObject({ status: 'draft', total: 140_000, kind: 'preorder' });
    expect(order.code).toMatch(/^K\d{4,}$/);
    expect(catalog.reservations.size).toBe(0);
  });

  it('returns the same draft for the same idempotency key, also concurrently', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => service().createDraft('buyer-1', request, 'key-1')),
    );
    expect(new Set(results.map((o) => o.id)).size).toBe(1);
  });

  it('refuses more than is available', async () => {
    catalog.available = 1;
    await expect(service().createDraft('buyer-1', request)).rejects.toMatchObject({
      code: 'NOT_AVAILABLE',
    });
  });

  it('hides other buyers orders', async () => {
    const order = await service().createDraft('buyer-1', request);
    await expect(service().get(order.id, 'buyer-2')).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
    await expect(service().pay(order.id, 'buyer-2')).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
  });
});

describe('confirmation saga', () => {
  const draft = async () => (await service().createDraft('buyer-1', request)).id;

  it('reserves then waits for payment', async () => {
    const order = await service().confirm(await draft(), 'buyer-1', 'Sari');
    expect(order.status).toBe('awaiting_payment');
    expect(await events()).toEqual(['order.status_changed', 'order.awaiting_payment']);
  });

  it('rejects when stock ran out', async () => {
    const id = await draft();
    catalog.outcome = 'insufficient';
    await expect(service().confirm(id, 'buyer-1', 'Sari')).resolves.toMatchObject({
      status: 'rejected',
    });
  });

  it('cancels the draft when the price changed', async () => {
    const id = await draft();
    catalog.price = 80_000;
    await expect(service().confirm(id, 'buyer-1', 'Sari')).rejects.toMatchObject({
      code: 'PRICE_CHANGED',
    });
    await expect(service().get(id, 'buyer-1')).resolves.toMatchObject({ status: 'cancelled' });
  });

  it('recovers after dying between the reservation and the answer', async () => {
    const id = await draft();
    catalog.mode = 'lose-response';
    await expect(service().confirm(id, 'buyer-1', 'Sari')).resolves.toMatchObject({
      status: 'reserving',
    });
    catalog.mode = 'ok';
    advance(10);
    await service().recoverReservations(); // instance baru, seperti setelah restart
    await expect(service().get(id, 'buyer-1')).resolves.toMatchObject({
      status: 'awaiting_payment',
    });
    expect(catalog.reservations.size).toBe(1);
  });

  it('gives up after repeated failures and asks for a release', async () => {
    const id = await draft();
    catalog.mode = 'down';
    await service().confirm(id, 'buyer-1', 'Sari');
    for (let i = 0; i < 6; i += 1) {
      advance(10);
      await service().recoverReservations();
    }
    await expect(service().get(id, 'buyer-1')).resolves.toMatchObject({ status: 'rejected' });
    expect(await events()).toContain('order.rejected');
  });

  it('keeps recovering other orders when one of them fails unexpectedly', async () => {
    const broken = await draft();
    const healthy = await draft();
    catalog.mode = 'down';
    await service().confirm(broken, 'buyer-1', 'Sari');
    await service().confirm(healthy, 'buyer-1', 'Sari');
    catalog.mode = 'ok';
    catalog.explodeFor.add(broken);
    advance(10);
    await service().recoverReservations();
    await expect(service().get(healthy, 'buyer-1')).resolves.toMatchObject({
      status: 'awaiting_payment',
    });
  });

  it('leaves a fresh reservation alone', async () => {
    const id = await draft();
    catalog.mode = 'down';
    await service().confirm(id, 'buyer-1', 'Sari');
    const calls = catalog.reserveCalls;
    await service().recoverReservations();
    expect(catalog.reserveCalls).toBe(calls);
  });

  it('is safe to confirm twice', async () => {
    const id = await draft();
    const results = await Promise.all([
      service().confirm(id, 'buyer-1', 'Sari'),
      service().confirm(id, 'buyer-1', 'Sari'),
    ]);
    expect(results.every((o) => ['reserving', 'awaiting_payment'].includes(o.status))).toBe(true);
    expect(catalog.reservations.size).toBe(1);
  });
});

describe('payment and expiry', () => {
  const waiting = async () => {
    const order = await service().createDraft('buyer-1', request);
    await service().confirm(order.id, 'buyer-1', 'Sari');
    return order.id;
  };

  it('pays once even when the button is pressed twice', async () => {
    const id = await waiting();
    await Promise.all([service().pay(id, 'buyer-1'), service().pay(id, 'buyer-1')]);
    expect((await events()).filter((t) => t === 'order.paid')).toHaveLength(1);
  });

  it('expires unpaid orders and refuses late payment', async () => {
    const id = await waiting();
    advance(61 * 60);
    await expect(service().pay(id, 'buyer-1')).rejects.toMatchObject({ code: 'EXPIRED' });
    await service().expireDue();
    await expect(service().get(id, 'buyer-1')).resolves.toMatchObject({ status: 'expired' });
    expect(await events()).toContain('order.expired');
  });

  it('lets the seller move a paid order along', async () => {
    const id = await waiting();
    await service().pay(id, 'buyer-1');
    await service().sellerAction(id, 'start_production');
    await service().sellerAction(id, 'mark_ready');
    await expect(service().sellerAction(id, 'complete')).resolves.toMatchObject({
      status: 'completed',
    });
    await expect(service().sellerAction(id, 'complete')).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
    });
  });
});
