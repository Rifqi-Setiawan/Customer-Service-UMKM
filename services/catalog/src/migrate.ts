// Langkah terpisah sebelum service naik: migrasi skema, lalu data contoh bila diminta.
import { fileURLToPath } from 'node:url';
import { createPool, migrate } from '@toko/platform';
import { createCatalogService } from './application/catalog-service.js';
import { postgresCatalogRepository } from './infrastructure/db/postgres-catalog-repository.js';
import { seedDemoProducts } from './infrastructure/seed.js';

const url = process.env['DATABASE_URL'];
if (!url) throw new Error('DATABASE_URL is required');
const pool = createPool(url);
try {
  await migrate(pool, fileURLToPath(new URL('../migrations', import.meta.url)));
  if (process.env['SEED_DEMO'] === 'true') {
    await seedDemoProducts(
      createCatalogService({
        repository: postgresCatalogRepository(pool),
        clock: () => new Date(),
      }),
    );
  }
} finally {
  await pool.end();
}
