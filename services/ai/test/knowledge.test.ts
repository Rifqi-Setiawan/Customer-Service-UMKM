import { fileURLToPath } from 'node:url';
import { migrate } from '@toko/platform';
import { createTestDatabase, type TestDatabase } from '@toko/platform/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createKnowledgeService } from '../src/application/knowledge-service.js';
import { hashingEmbedding } from '../src/infrastructure/hashing-embedding.js';
import { postgresKnowledgeRepository } from '../src/infrastructure/postgres-knowledge-repository.js';

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase();
  await migrate(db.pool, fileURLToPath(new URL('../migrations', import.meta.url)));
});
afterAll(() => db.drop());

describe('knowledge', () => {
  it('finds store rules and product facts, and replaces a product when it changes', async () => {
    const knowledge = createKnowledgeService({
      repository: postgresKnowledgeRepository(db.pool),
      embedding: hashingEmbedding,
    });
    await knowledge.indexStorePolicy();
    await knowledge.indexStorePolicy();
    const product = {
      id: 'brownies-panggang',
      name: 'Brownies Panggang',
      description: 'Tahan 3 hari suhu ruang. Mengandung kacang.',
      priceRupiah: 70_000,
      kind: 'preorder' as const,
      leadDays: 2,
      dailyCapacity: 8,
      active: true,
    };
    await knowledge.indexProduct(product);
    await knowledge.indexProduct({ ...product, description: 'Tahan 4 hari. Mengandung kacang.' });

    const pay = await knowledge.search('cara bayar dp gimana?');
    expect(pay[0]?.title).toMatch(/bayar/i);
    const allergy = await knowledge.search('brownies ada kacangnya?');
    expect(allergy[0]?.content).toContain('4 hari');
    const count = await db.pool.query(
      "SELECT count(*)::int AS n FROM documents WHERE source = 'product'",
    );
    expect(count.rows[0]).toEqual({ n: 1 });

    await knowledge.indexProduct({ ...product, active: false });
    const gone = await knowledge.search('brownies');
    expect(gone.some((d) => d.title.includes('Brownies'))).toBe(false);
  });
});
