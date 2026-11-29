import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { availabilitySchema, errorBodySchema, reserveResponseSchema } from '@toko/contracts';
import { createLogger, migrate } from '@toko/platform';
import { createTestDatabase, type TestDatabase } from '@toko/platform/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createCatalogService } from '../src/application/catalog-service.js';
import { loadCatalogConfig } from '../src/config.js';
import { postgresCatalogRepository } from '../src/infrastructure/db/postgres-catalog-repository.js';
import { seedDemoProducts } from '../src/infrastructure/seed.js';

const TOKEN = 'internal-token-for-tests';
const headers = { 'x-internal-token': TOKEN };
let db: TestDatabase;
let app: ReturnType<typeof buildApp>;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool, fileURLToPath(new URL('../migrations', import.meta.url)));
  const catalog = createCatalogService({
    repository: postgresCatalogRepository(db.pool),
    clock: () => new Date('2026-11-29T03:00:00Z'),
  });
  await seedDemoProducts(catalog);
  await seedDemoProducts(catalog); // idempoten
  app = buildApp({
    config: loadCatalogConfig({
      DATABASE_URL: db.url,
      INTERNAL_TOKEN: TOKEN,
      NATS_URL: 'nats://localhost:4222',
    }),
    logger: createLogger({ service: 'catalog', level: 'silent' }),
    catalog,
    probes: [],
  });
});
afterAll(async () => {
  await app.close();
  await db.drop();
});

const get = (url: string) => app.inject({ url, headers });

describe('catalog HTTP', () => {
  it('requires the internal token', async () => {
    for (const url of ['/products', '/availability?date=2026-12-05']) {
      expect((await app.inject(url)).statusCode).toBe(401);
    }
    const res = await app.inject({ method: 'POST', url: '/reservations', payload: {} });
    expect(res.statusCode).toBe(401);
  });

  it('lists the demo products once', async () => {
    const res = await get('/products');
    expect(res.statusCode).toBe(200);
    expect(res.json<unknown[]>()).toHaveLength(6);
  });

  it('answers availability in the contract shape', async () => {
    const res = await get('/availability?date=2026-12-05');
    expect(availabilitySchema.parse(res.json()).items.length).toBe(6);
  });

  it('reserves and releases', async () => {
    const orderId = randomUUID();
    const payload = {
      orderId,
      pickupDate: '2026-12-05',
      items: [{ productId: 'brownies-panggang', quantity: 2 }],
    };
    const res = await app.inject({ method: 'POST', url: '/reservations', headers, payload });
    expect(reserveResponseSchema.parse(res.json()).outcome).toBe('reserved');
    const released = await app.inject({
      method: 'POST',
      url: `/reservations/${orderId}/release`,
      headers,
    });
    expect(released.statusCode).toBe(204);
  });

  it.each([
    ['/products/tidak-ada', 404, 'PRODUCT_NOT_FOUND'],
    ['/availability?date=2026-02-30', 422, 'INVALID_DATE'],
    ['/availability', 400, 'BAD_REQUEST'],
  ])('maps errors for %s', async (url, status, code) => {
    const res = await get(url);
    expect(res.statusCode).toBe(status);
    expect(errorBodySchema.parse(res.json()).error.code).toBe(code);
  });

  it('rejects a malformed reservation body', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/reservations',
      headers,
      payload: { orderId: 'x', pickupDate: 'besok', items: [] },
    });
    expect(res.statusCode).toBe(400);
  });
});
