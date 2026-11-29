import { fileURLToPath } from 'node:url';
import { migrate } from '@toko/platform';
import { createTestDatabase, type TestDatabase } from '@toko/platform/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAuthService, type AuthService } from '../src/application/auth-service.js';
import { argon2Hasher } from '../src/infrastructure/argon2-hasher.js';
import { postgresSellerRepository } from '../src/infrastructure/postgres-seller-repository.js';

let db: TestDatabase;
function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('expected a value');
  return value;
}
let auth: AuthService;
let now: Date;

beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool, fileURLToPath(new URL('../migrations', import.meta.url)));
});
afterAll(() => db.drop());
beforeEach(async () => {
  await db.pool.query('TRUNCATE sessions, sellers CASCADE');
  now = new Date('2026-11-29T03:00:00Z');
  auth = createAuthService({
    repository: postgresSellerRepository(db.pool),
    hasher: argon2Hasher,
    clock: () => now,
  });
  await auth.ensureAccounts({ ownerUsername: 'pemilik', ownerPassword: 'kata-sandi-panjang-1' });
});

describe('password hashing', () => {
  it('verifies the right password only, and salts each hash', async () => {
    const a = await argon2Hasher.hash('rahasia');
    const b = await argon2Hasher.hash('rahasia');
    expect(a).not.toBe(b);
    expect(a.startsWith('argon2id$')).toBe(true);
    await expect(argon2Hasher.verify('rahasia', a)).resolves.toBe(true);
    await expect(argon2Hasher.verify('Rahasia', a)).resolves.toBe(false);
    await expect(argon2Hasher.verify('x', 'rusak')).resolves.toBe(false);
  });
});

describe('auth', () => {
  it('logs the owner in and resolves the session', async () => {
    const token = await auth.login('pemilik', 'kata-sandi-panjang-1');
    expect(token).toBeTypeOf('string');
    await expect(auth.session(must(token))).resolves.toMatchObject({ role: 'owner' });
  });

  it('gives the same answer for a wrong password and an unknown user', async () => {
    await expect(auth.login('pemilik', 'salah')).resolves.toBeNull();
    await expect(auth.login('tidak-ada', 'salah')).resolves.toBeNull();
  });

  it('does not keep the raw token in the database', async () => {
    const token = await auth.login('pemilik', 'kata-sandi-panjang-1');
    const stored = await db.pool.query<{ token_hash: string }>('SELECT token_hash FROM sessions');
    expect(stored.rows[0]?.token_hash).not.toBe(token);
  });

  it('expires sessions and ends them on logout', async () => {
    const token = must(await auth.login('pemilik', 'kata-sandi-panjang-1'));
    now = new Date(now.getTime() + 13 * 3_600_000);
    await expect(auth.session(token)).resolves.toBeNull();
    now = new Date('2026-11-29T03:00:00Z');
    const again = must(await auth.login('pemilik', 'kata-sandi-panjang-1'));
    await auth.logout(again);
    await expect(auth.session(again)).resolves.toBeNull();
  });

  it('opens a demo session without a password', async () => {
    const token = await auth.demoLogin();
    await expect(auth.session(token)).resolves.toMatchObject({ role: 'demo' });
  });

  it('cannot log in to the demo account with a password', async () => {
    await expect(auth.login('demo', '')).resolves.toBeNull();
  });

  it('does not create an owner without a long enough password', async () => {
    await db.pool.query('TRUNCATE sessions, sellers CASCADE');
    await auth.ensureAccounts({ ownerUsername: 'pemilik', ownerPassword: 'pendek' });
    const owners = await db.pool.query("SELECT 1 FROM sellers WHERE role = 'owner'");
    expect(owners.rowCount).toBe(0);
  });
});
