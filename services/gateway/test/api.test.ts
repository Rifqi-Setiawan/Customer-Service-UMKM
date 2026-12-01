import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createLogger, migrate } from '@toko/platform';
import { createTestDatabase, type TestDatabase } from '@toko/platform/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { createAuthService } from '../src/application/auth-service.js';
import { loadGatewayConfig } from '../src/config.js';
import { argon2Hasher } from '../src/infrastructure/argon2-hasher.js';
import { postgresSellerRepository } from '../src/infrastructure/postgres-seller-repository.js';

const OWNER_PASSWORD = 'kata-sandi-panjang-1';
const ORDER_OF_OTHER = '00000000-0000-4000-8000-0000000000bb';
let db: TestDatabase;
let upstream: Server;
let seen: { url: string; buyer: string | undefined; token: string | undefined }[];
let app: ReturnType<typeof buildApp>;

/** Satu server palsu yang berperan sebagai catalog, order, dan chat. */
function fakeServices(request: IncomingMessage, respond: (status: number, body: unknown) => void) {
  seen.push({
    url: request.url ?? '',
    buyer: request.headers['x-buyer-id'] as string | undefined,
    token: request.headers['x-internal-token'] as string | undefined,
  });
  const url = request.url ?? '';
  if (url.startsWith('/products')) {
    respond(200, [
      { id: 'nastar', name: 'Nastar', stockOnHand: 9, stockReserved: 2, priceRupiah: 1 },
    ]);
  } else if (url.startsWith(`/seller/orders/${ORDER_OF_OTHER}`)) {
    respond(200, { id: ORDER_OF_OTHER, buyerId: 'someone-else' });
  } else if (url === '/messages') {
    respond(200, '{"type":"done"}\n');
  } else respond(200, { ok: true });
}

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool, fileURLToPath(new URL('../migrations', import.meta.url)));
  upstream = createServer((request, response) => {
    request.resume();
    request.on('end', () => {
      fakeServices(request, (status, body) => {
        response.writeHead(status, { 'content-type': 'application/json' });
        response.end(typeof body === 'string' ? body : JSON.stringify(body));
      });
    });
  });
  await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${String((upstream.address() as AddressInfo).port)}`;
  const config = loadGatewayConfig({
    DATABASE_URL: db.url,
    CATALOG_URL: base,
    ORDER_URL: base,
    CHAT_URL: base,
    WHATSAPP_URL: base,
    INTERNAL_TOKEN: 'internal-token-for-tests',
    SESSION_SECRET: 's'.repeat(32),
    COOKIE_SECURE: 'false',
  });
  const auth = createAuthService({
    repository: postgresSellerRepository(db.pool),
    hasher: argon2Hasher,
    clock: () => new Date(),
  });
  await auth.ensureAccounts({ ownerUsername: 'pemilik', ownerPassword: OWNER_PASSWORD });
  app = buildApp({
    config,
    logger: createLogger({ service: 'gateway', level: 'silent' }),
    auth,
    probes: [],
  });
});
afterAll(async () => {
  await app.close();
  upstream.closeAllConnections();
  upstream.close();
  await db.drop();
});
beforeEach(() => {
  seen = [];
});

const write = { 'x-requested-with': 'toko-kue', 'content-type': 'application/json' };
interface Cookie {
  name: string;
  value: string;
  httpOnly?: boolean;
}
const cookieOf = (res: { cookies: object[] }, name: string): Cookie | undefined =>
  (res.cookies as Cookie[]).find((c) => c.name === name);
function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('expected a value');
  return value;
}

describe('buyer API', () => {
  it('gives each browser a stable, signed buyer id and passes it on', async () => {
    const first = await app.inject('/api/chat');
    const buyer = cookieOf(first, 'buyer');
    expect(buyer?.httpOnly).toBe(true);
    const second = await app.inject({ url: '/api/chat', cookies: { buyer: must(buyer).value } });
    expect(cookieOf(second, 'buyer')).toBeUndefined();
    expect(seen[0]?.buyer).toBe(seen[1]?.buyer);
    expect(seen[0]?.token).toBe('internal-token-for-tests');
  });

  it('replaces a forged buyer cookie', async () => {
    await app.inject({ url: '/api/chat', cookies: { buyer: 'buyer-chosen-by-attacker' } });
    expect(seen[0]?.buyer).not.toBe('buyer-chosen-by-attacker');
  });

  it('hides stock internals from the public product list', async () => {
    const res = await app.inject('/api/products');
    expect(res.json()).toEqual([{ id: 'nastar', name: 'Nastar', priceRupiah: 1 }]);
  });

  it('refuses state changes without the custom header (cross-site requests)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/chat/messages',
      payload: { text: 'x' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('streams chat replies through', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/chat/messages',
      headers: write,
      payload: { text: 'x' },
    });
    expect(res.payload).toBe('{"type":"done"}\n');
  });
});

describe('seller API', () => {
  const login = (password: string) =>
    app.inject({
      method: 'POST',
      url: '/api/seller/login',
      headers: write,
      payload: { username: 'pemilik', password },
    });

  it('requires a session', async () => {
    expect((await app.inject('/api/seller/orders')).statusCode).toBe(401);
  });

  it('lets the owner in and edit products', async () => {
    const res = await login(OWNER_PASSWORD);
    const session = cookieOf(res, 'seller_session');
    expect(session?.httpOnly).toBe(true);
    const edit = await app.inject({
      method: 'PUT',
      url: '/api/seller/products/nastar/stock',
      headers: write,
      cookies: { seller_session: must(session).value },
      payload: { onHand: 5 },
    });
    expect(edit.statusCode).toBe(200);
  });

  it('keeps the demo seller away from products and other buyers', async () => {
    const visit = await app.inject('/api/chat');
    const buyer = must(cookieOf(visit, 'buyer')).value;
    const demo = await app.inject({
      method: 'POST',
      url: '/api/seller/demo',
      headers: write,
      cookies: { buyer },
      payload: {},
    });
    const cookies = { buyer, seller_session: must(cookieOf(demo, 'seller_session')).value };

    const edit = await app.inject({
      method: 'PUT',
      url: '/api/seller/products/nastar/stock',
      headers: write,
      cookies,
      payload: { onHand: 5 },
    });
    expect(edit.statusCode).toBe(403);

    const other = await app.inject({
      method: 'POST',
      url: `/api/seller/orders/${ORDER_OF_OTHER}/action`,
      headers: write,
      cookies,
      payload: { action: 'complete' },
    });
    expect(other.statusCode).toBe(403);

    seen = [];
    await app.inject({ url: '/api/seller/orders', cookies });
    expect(seen[0]?.url).toContain(`buyerId=`);
  });

  it('lets only the owner link WhatsApp', async () => {
    const owner = must(cookieOf(await login(OWNER_PASSWORD), 'seller_session')).value;
    seen = [];
    const status = await app.inject({
      url: '/api/seller/whatsapp',
      cookies: { seller_session: owner },
    });
    expect(status.statusCode).toBe(200);
    const connect = await app.inject({
      method: 'POST',
      url: '/api/seller/whatsapp/connect',
      headers: write,
      cookies: { seller_session: owner },
      payload: {},
    });
    expect(connect.statusCode).toBe(200);
    expect(seen.map((s) => s.url)).toEqual(['/link', '/link/connect']);

    const demo = await app.inject({
      method: 'POST',
      url: '/api/seller/demo',
      headers: write,
      payload: {},
    });
    const demoStatus = await app.inject({
      url: '/api/seller/whatsapp',
      cookies: { seller_session: must(cookieOf(demo, 'seller_session')).value },
    });
    expect(demoStatus.statusCode).toBe(403);
  });

  it('slows down password guessing', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 12; i += 1) codes.push((await login('salah')).statusCode);
    expect(codes.slice(0, 3)).toEqual([401, 401, 401]);
    expect(codes).toContain(429);
  });
});
