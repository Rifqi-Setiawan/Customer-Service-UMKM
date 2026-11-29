import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../src/index.js';
import { createTestDatabase, type TestDatabase } from '../src/testing.js';

const directory = fileURLToPath(new URL('./fixtures/migrations', import.meta.url));

describe('migrate', () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await createTestDatabase();
  });
  afterAll(() => db.drop());

  it('applies files in order, once, even when run concurrently', async () => {
    await Promise.all([migrate(db.pool, directory), migrate(db.pool, directory)]);
    await migrate(db.pool, directory);
    const things = await db.pool.query('SELECT id FROM things');
    expect(things.rows).toEqual([{ id: 1 }]);
  });
});
