import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { createPool, type Pool } from './database.js';

export interface TestDatabase {
  pool: Pool;
  url: string;
  drop(): Promise<void>;
}

const DEFAULT_URL = 'postgres://postgres:local-dev-only@127.0.0.1:55440/postgres';

/** Database kosong berumur pendek di server Postgres pengembangan atau CI. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const adminUrl = process.env['TEST_DATABASE_URL'] ?? DEFAULT_URL;
  const name = `test_${randomBytes(8).toString('hex')}`;
  const admin = async (sql: string): Promise<void> => {
    const client = new pg.Client({ connectionString: adminUrl });
    await client.connect();
    try {
      await client.query(sql);
    } finally {
      await client.end();
    }
  };
  await admin(`CREATE DATABASE ${name}`);
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const pool = createPool(url.toString());
  // DROP ... WITH (FORCE) bisa memutus sambungan yang sedang ditutup pool.end(); error itu
  // diharapkan saat membongkar tes, jadi jangan biarkan menjadi uncaught exception.
  pool.on('error', () => undefined);
  return {
    pool,
    url: url.toString(),
    async drop() {
      await pool.end();
      await admin(`DROP DATABASE ${name} WITH (FORCE)`);
    },
  };
}
