import { fileURLToPath } from 'node:url';
import { createPool, migrate } from '@toko/platform';

const url = process.env['DATABASE_URL'];
if (!url) throw new Error('DATABASE_URL is required');
const pool = createPool(url);
try {
  await migrate(pool, fileURLToPath(new URL('../migrations', import.meta.url)));
} finally {
  await pool.end();
}
